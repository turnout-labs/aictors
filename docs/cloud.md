# Aictors in the cloud

A cloud run is the same run in a browser on Cloudflare instead of on your computer: for a CI job, or for several runs at once. You deploy the service to your own Cloudflare account. Back to the [README](../README.md).

```sh
export AICTORS_CLOUD_URL=https://aictors-cloud.<your-subdomain>.workers.dev
export AICTORS_CLOUD_TOKEN=aic_...

npx aictors run checkout --cloud                                    # at the checklist's own URL
npx aictors run checkout --cloud --url https://preview.example.com  # the same pages on a preview deployment
```

The CLI sends the checklist, its actor and your [model connection](studio.md#model-connection), follows the run, and writes its files to `.aictors/runs/` when it ends. Studio and the viewer show it like any other run, marked Cloud. The command exits with 0 only when the checklist passed. Ctrl+C stops the run and still brings back what it found; a second Ctrl+C leaves at once.

What a cloud run cannot do:

- Reach your computer. The site and the model must both be at public addresses, so `local_base_url` is not used, and neither is a model in Ollama or LM Studio. The CLI says so before it sends anything.
- Use an actor with `persist_login`, whose login is kept on your computer.
- Be resumed, or run an interview.
- Start from Studio or a coding agent. For now it is the CLI and the API.

## Deploy it

You need a Cloudflare account on the Workers Paid plan (which Containers need), Docker running, and a checkout of this repository.

```sh
pnpm install
pnpm exec wrangler login
pnpm cloud:deploy               # builds the image, creates the database and the bucket, deploys
pnpm cloud:migrate --remote     # creates the tables
pnpm cloud:token my-team laptop # prints a token, and the command that adds it to the service
```

The first deploy writes the ids of your database and bucket into `cloud/wrangler.jsonc`. Keep them out of a pull request.

Then set how long results are kept. Screenshots can show whatever the actor saw, so do not keep them for ever:

```sh
pnpm exec wrangler r2 bucket lifecycle add <bucket> expire-runs --expire-days 30
```

To try it on your computer first, with Docker running: `pnpm cloud:migrate --local`, then `pnpm cloud:dev`, then add a token with `--local`.

A token belongs to a workspace and sees only that workspace's runs. To revoke one, set its `revoked_at`: `UPDATE tokens SET revoked_at = datetime('now') WHERE workspace = 'my-team' AND name = 'laptop'`.

Limits, in `cloud/wrangler.jsonc`:

| Setting               | Default | What it limits                                                           |
| --------------------- | ------- | ------------------------------------------------------------------------ |
| `MAX_CONCURRENT_RUNS` | 3       | Runs one workspace has going at once. One more is refused, not queued    |
| `MAX_RUN_MINUTES`     | 60      | How long a run may take before it is stopped                             |
| `max_instances`       | 10      | Browsers across every workspace, and so the most Cloudflare can bill for |

A run also keeps the model limits it has [on your computer](studio.md#a-studio-run), and `--max-steps` may go up to 200.

## How it works

```
aictors run --cloud ──▶ Worker (cloud/src/index.ts)     checks the token and the request
                          │  D1: tokens, and a row per run
                          ▼
                        Durable Object, one per run      starts the container, polls it every 3 s,
                          │  R2: the run's files         copies new files, settles the run
                          ▼
                        Container, one per run           Chromium and the same runner as
                          (cloud/container/)             `aictors run`, destroyed afterwards
```

- **A container, not Browser Run.** The runner needs a file system, a Chrome it launches itself and runs of many minutes. In a container it is the code in `src/` unchanged, so a cloud run gets the same guards, files and scoring as a local one. Cloudflare's hosted browsers would have needed a second driver and a second store.
- **Files leave as they are written.** If the container dies, the run is marked failed and everything up to the last few seconds is already in R2.
- **Nothing is left running.** The Durable Object's alarm is set before each step that could fail, so every run ends: finished, stopped, over its time, or failed.

## Your model key

Cloud runs use your own connection, as Studio does. The key goes over HTTPS to your service, passes through the memory of the Worker and the Durable Object, and is held in the memory of that run's container. It is never written to D1, R2, a file or a log, which is why a run that cannot start now is refused rather than queued. `test/cloud.test.ts` checks the stores.

Each run has a container to itself. The browser works beside the runner, so the runner answers only to a secret made for that one container, and Chromium does not run as root.

## API

Every route but `GET /health` needs `Authorization: Bearer <token>`. Errors are `{"error": "..."}`.

| Route                            | What it does                                                            |
| -------------------------------- | ----------------------------------------------------------------------- |
| `POST /v1/runs`                  | Start a run. Answers 201 once its browser is up; 429 at the limit       |
| `GET /v1/runs`                   | The workspace's latest 50 runs                                          |
| `GET /v1/runs/<id>`              | One run: `status`, `outcome`, `error`, `last`, `steps` and its `files`  |
| `GET /v1/runs/<id>/files/<path>` | One file, such as `run.json` or `shots/<check>.png`, during the run too |
| `POST /v1/runs/<id>/stop`        | End the run at its next step                                            |

`status` is `starting`, `running`, `completed`, `stopped` or `failed`. `completed` means the run finished: `outcome` says whether it `passed`, `failed` or was `inconclusive`. The body of `POST /v1/runs` is `RunRequestSchema` in `src/cloud-protocol.ts`.

## In CI

```yaml
- run: npx -y aictors run checkout --cloud --url "$PREVIEW_URL"
  env:
    AICTORS_CLOUD_URL: ${{ vars.AICTORS_CLOUD_URL }}
    AICTORS_CLOUD_TOKEN: ${{ secrets.AICTORS_CLOUD_TOKEN }}
    ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
```

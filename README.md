# <img src="https://raw.githubusercontent.com/turnout-labs/aictors/main/docs/brand/aictors-icon-512.png" alt="" width="36" height="36"> Aictors

[![CI](https://github.com/turnout-labs/aictors/actions/workflows/ci.yml/badge.svg)](https://github.com/turnout-labs/aictors/actions/workflows/ci.yml) [![Licence](https://img.shields.io/badge/licence-Apache--2.0-blue.svg)](./LICENSE)

User testing with AI personas. Find where your product loses people, before it loses you customers. Website: [aictors.app](https://aictors.app).

An actor is an AI persona with a goal and a point of view: a first-time shopper, say, or a busy finance manager. It works through your product in a real Chrome browser on your computer, following a checklist you wrote, and brings back evidence for every check: the verdict, what it saw and a screenshot of the moment. You can watch it live.

Aictors is free and open source. It works on a prototype running locally, a staging site or the live product, and it uses the coding agent or AI model you already have.

## Two ways to use it

**In Aictors Studio.** Studio is a local app that opens in your browser. Run this in your project folder:

```sh
npx aictors studio
```

Studio is where you set up a project, write actors and checklists, watch a run live and read the results. It needs a model connection of your own: an Anthropic API key, or an OpenAI-compatible endpoint such as OpenAI, OpenRouter, or a local model in Ollama or LM Studio. It never uses a Claude subscription.

**From your coding agent.** If you design in code with Claude Code, install the plugin and ask for a run:

```sh
claude plugin marketplace add https://aictors.app/marketplace.json
claude plugin install aictors@aictors
```

In Claude Code, `/aictors:setup` writes your first actor and checklists, and `/aictors:run <checklist>` runs one. Your agent plays the actor itself, so there is no model connection to set up.

In Codex or the ChatGPT desktop app, install the plugin and ask for the same things in your own words, such as "Set up Aictors in this project":

```sh
codex plugin marketplace add turnout-labs/aictors
codex plugin add aictors@aictors
```

Other MCP clients work too: [setup for each](docs/coding-agents.md).

Both keep everything in the same `.aictors/` folder in your project, so a run your agent starts shows up in Studio, and every run is a file you can commit and share with your team.

<img src="https://raw.githubusercontent.com/turnout-labs/aictors/main/docs/images/how-it-fits.svg" alt="Diagram: your coding agent (npx aictors mcp) and Aictors Studio (npx aictors studio) both read and write the .aictors/ folder in your project, and both drive Chrome on your computer. In the agent, your agent plays the actor; in Studio, your model connection does.">

## The loop

Run a checklist, read what failed, fix it, run it again.

1. **Run it.** Watch the actor work through your product live, and stop it whenever you like.
2. **Read what failed.** Every verdict comes with its evidence: a pass has to point to text or an element that is on the page, and a failure says what the actor did and what it saw, with a screenshot.
3. **Fix it and run again.** Change the design yourself or hand the failure to your coding agent, then run the checklist again. Each run is compared with the ones before it: which checks were fixed or broke, and which numbers moved further than they usually do.

While the actor works, the browser takes its own measurements: steps, times it went back, load speed, layout shift, form fields and accessibility problems on each page. They are measured, not judged by the model.

Interviews work the same way: the actor answers your discussion guide in character, then rates the product on the UMUX usability questionnaire.

## Inside Studio

A new project starts with a guided setup on one page: Studio finds your product running locally and the pages in it, drafts an actor and two to four checklists, and shows you every file before it saves anything. After that, you edit actors and checklists as forms, and Studio tells you what to fix beside the field. Each one is saved as a JSON file in `.aictors/`.

More on setup, the model connection and run limits: [docs/studio.md](docs/studio.md).

## In the cloud

`aictors run <checklist> --cloud` runs a checklist in a browser hosted by [Backsaw](https://backsaw.app) instead of on your computer, and brings the results back to `.aictors/runs/` like any other run. You sign in with your Backsaw account, and the run uses your Backsaw plan's browser minutes and AI allowance, so there is no model connection to set up.

```sh
npx aictors login
npx aictors run checkout --cloud
```

It is for Backsaw projects with hosted checklists turned on, which is not everyone yet. Your checklist, its actor and the text of the pages it visits go to Backsaw. What a cloud run can and cannot do: [docs/cloud.md](docs/cloud.md).

## In Backsaw

[Backsaw](https://backsaw.app) can give its coding sessions Aictors, so the agent working on a task runs your checklists against its change before it opens the pull request.

## Reference

### Commands

```sh
npx aictors studio [dir]           # open Studio for a project (the default in a terminal; --port, --no-open)
npx aictors run <checklist>        # run a checklist on your model connection (--resume, --max-steps)
npx aictors run <checklist> --cloud # run it in a browser hosted by Backsaw (--url, --project, --max-steps)
npx aictors login                  # sign in to Backsaw, for cloud runs (--no-open); also `logout` and `whoami`
npx aictors mcp                    # the MCP server; your coding agent starts this for you
npx aictors view [dir]             # a read-only viewer for a project's runs
npx aictors doctor                 # checks Node, Chrome, the viewer port, the project, how runs are billed and your Backsaw sign-in
```

The tools your coding agent gets are listed in [docs/coding-agents.md](docs/coding-agents.md#tools).

### Files

```
.aictors/
  aictors.json              your product's local address, and the browser, screenshot and safety settings
  actors/<slug>.json        who the actor is
  checklists/<slug>.json    where the actor starts, what it does and the checks
  runs/<stamp>-<checklist>/ run.json, activity.jsonl, audits.json, shots/<check>.png, steps/<n>.jpg
  interviews/<slug>.json    a discussion guide, with a UMUX questionnaire at the end
  interview-runs/<stamp>-<interview>/ each session's transcript and ratings
  .live/                    what the viewer needs while it is open (not committed)
```

Every field, and how a run is scored: [docs/files-and-safety.md](docs/files-and-safety.md).

### Safety

- Every run gets a fresh Chrome profile, deleted afterwards. Your own profile, with your history and sign-ins, is never used.
- The browser reaches local and private addresses only for the product you are testing.
- On any other site, the actor refuses to pay, subscribe, create an account or type a password or card number (set `safety` to `off` when your product signs in on another domain).
- The viewer and Studio are open to this computer only (`127.0.0.1`) and need the key from the link they print.

The full rules: [docs/files-and-safety.md#safety](docs/files-and-safety.md#safety).

### Which AI model it uses

On your computer, Aictors only ever uses a model you chose.

- **In your coding agent**, the agent plays the actor. Aictors never calls a model of its own, never starts an agent and never reads an agent's credentials.
- **In Studio**, runs use only the connection you set up: an Anthropic API key or an OpenAI-compatible endpoint (OpenAI, OpenRouter, or a local server such as Ollama or LM Studio). Your key stays in `~/.aictors/credentials.json`, readable by you only, and never reaches the page or the project.
- **In a cloud run** (`--cloud`), Backsaw runs the actor on your Backsaw project's AI allowance. Your own model connection is not used or sent.

Nothing in this package uses a Claude subscription: no claude.ai sign-in, no Claude Code credentials, no `claude` process. `test/no-model.test.ts` fails the build if any of that changes.

### Account

Only cloud runs need one: your Backsaw account, signed in from Studio's Settings or with `npx aictors login`. Everything else works without signing in. What signing in allows, and where it is kept: [docs/studio.md](docs/studio.md#backsaw-account).

### Requirements

Node 22.18 or later, and Google Chrome (or Playwright's Chromium, from `npx playwright install chromium`). To run in a hosted browser instead, such as Browserbase or Cloudflare Browser Run, set `AICTORS_BROWSER_URL` to its DevTools address: [a remote browser](docs/files-and-safety.md#a-remote-browser).

## Contributing

Issues and pull requests are welcome: see [CONTRIBUTING.md](./CONTRIBUTING.md), and report security problems privately as [SECURITY.md](./SECURITY.md) describes.

For visual changes, see the [brand guide and design kit](docs/brand.md).

## Licence

[Apache-2.0](./LICENSE), copyright 2027 Turnout Labs Ltd. Aictors is a trademark of Turnout Labs Ltd.

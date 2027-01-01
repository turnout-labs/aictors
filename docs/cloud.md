# Cloud runs

Cloud runs are the hands-off way to run the checklists you already have, with no Chrome to install and no model to connect. `aictors run <checklist> --cloud` runs a checklist in a browser hosted by [Backsaw](https://backsaw.app) instead of in Chrome on your computer. The results come back to `.aictors/runs/`, where Studio and the viewer show them like any other run. Back to the [README](../README.md).

Cloud runs need Aictors 0.5 or later. They come with every paid Backsaw plan, a trial of one included. On the free plan the command says so and nothing runs.

## Signing in

```sh
npx aictors login     # opens Backsaw in your browser (--no-open to print the address only)
npx aictors logout    # ends the sign-in, here and on Backsaw
```

If you use Backsaw with an email address rather than GitHub, sign in at [backsaw.app](https://backsaw.app) in that browser first. The browser has to be on the same computer as the command, because Backsaw sends it back to an address that only this computer answers.

`run --cloud` starts the sign-in itself when there is none and you are at a terminal. A sign-in ends after 30 days without use. It is kept in `~/.aictors/credentials.json`, readable by you only, beside your model connection. It is sent to Backsaw and nowhere else, and is never written to your project. `npx aictors doctor` says whether you are signed in.

## Running a checklist

```sh
npx aictors run checkout --cloud
npx aictors run checkout --cloud --url https://preview.example.com   # the same pages on another site
npx aictors run checkout --cloud --project my-shop                   # a Backsaw project other than your default
npx aictors run checkout --cloud --max-steps 30                      # fewer model calls; Backsaw has a limit of its own
```

The command prints the run's page in Backsaw, waits for it to finish and writes `run.json`, `activity.jsonl` and `shots/` to a new folder in `.aictors/runs/`. It exits with 0 only when the checklist passed. Ctrl+C stops the run; press it again to leave straight away. Results are sent when a run finishes, so one stopped part way usually leaves none, though the minutes it used still count.

A cloud run uses the checklist's own `url`, not the `local_base_url` in `aictors.json`. `--url` swaps the site and keeps the path.

## What it uses

A run uses your Backsaw plan's browser minutes and AI allowance. Your own model connection is not used, needed or sent.

## What goes to Backsaw

The checklist, its actor (its knowledge included, so keep passwords out of it) and the address go to Backsaw when the run starts. As it runs, Backsaw's browser opens your site, and the text of the pages goes to the AI model that plays the actor. The results, with a screenshot for each check, are kept in Backsaw as well as in your project. Nothing else in your project is sent.

## What it cannot do

For any of these, run the checklist on your computer without `--cloud`:

- **Private addresses.** It cannot reach `localhost` or your own network, and opens `https://` addresses only. Use a preview deployment with `--url`.
- **Kept logins.** An actor with `persist_login` is refused, because its login is on your computer.
- **Signing in or paying.** The actor does neither, and a check that needs one is not judged. A checklist run from Backsaw itself can start signed in, with a sign-in an owner saves once in Backsaw's browser (paid plans). One started from the command line cannot.
- **How something looks.** The actor reads pages as text, so a check about a colour, an image or a layout is not judged.
- **Resuming.** `--resume` is refused. Start a new run instead.
- **Project knowledge.** The actor cannot look anything up in your documents or notes, even if `knowledge.json` names it.
- **Interviews.** `--cloud` runs checklists only. Backsaw has hosted interviews of its own, which you set up and run there.

The first two and `--resume` are refused before anything is sent.

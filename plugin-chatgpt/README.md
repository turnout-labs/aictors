# Aictors for ChatGPT and Codex

User testing with AI personas. Find out where people get stuck, before your customers do.

An actor is an AI persona with a goal and a point of view. It works through your product in a real Chrome browser on your computer, following a checklist you wrote, and brings back evidence for every check: the verdict, what it saw and a screenshot of the moment. ChatGPT plays the actor itself, so there is no Aictors account and no model connection to set up. Every run is kept as files in your project, ready to commit.

## Install

```sh
codex plugin marketplace add turnout-labs/aictors
codex plugin add aictors@aictors
```

Then open a session in your project's folder. The plugin works in sessions on your computer, in Codex or the ChatGPT desktop app. It cannot run in ChatGPT on the web or in a cloud task, which have no access to your browser.

To update it: `codex plugin marketplace upgrade aictors`, then `codex plugin add aictors@aictors` again.

If you added Aictors with `codex mcp add` before, remove that first: `codex mcp remove aictors`.

## Use it

Ask in your own words:

- "Set up Aictors in this project" finds your product running locally and drafts an actor and checklists from its pages, showing each change first.
- "Run the checkout checklist" goes through it in Chrome and reports each failed check with a suggested fix, its evidence and a link to watch.
- "Show my Aictors runs" opens the viewer, with every run's verdicts and screenshots.
- "Check that Aictors can run here" looks at Node, Chrome, the viewer port and the project.

Setup can start your first actor from one of six common personas, from a first-time visitor to a keyboard-only user: [see them all](https://aictors.app/#personas).

To hear it in the actor's own words, ask for an [interview](https://github.com/turnout-labs/aictors/blob/main/docs/files-and-safety.md#interviews): the actor answers your discussion guide in character, then rates the product on the UMUX usability questionnaire.

## Requirements

Node 22.18 or later, and Google Chrome (or Playwright's Chromium). On native Windows, use WSL.

## What the plugin runs, sends and stores

- **One local MCP server.** `.mcp.json` starts `npx -y aictors@0.8.0 mcp`, the [`aictors`](https://www.npmjs.com/package/aictors) package on npm (Apache-2.0, published with provenance from [turnout-labs/aictors](https://github.com/turnout-labs/aictors)), pinned to an exact version. `npx` downloads it from the npm registry on first use. The server starts Chrome and a viewer on `127.0.0.1` only when a run starts or the viewer opens. Set `AICTORS_BROWSER_URL` where Codex starts and it uses [a hosted browser](https://github.com/turnout-labs/aictors/blob/main/docs/files-and-safety.md#a-remote-browser) instead.
- **No model calls of its own.** ChatGPT plays the actor, so runs count against your own ChatGPT plan, or your API key when Codex uses one. The server never calls a model and never reads your sign-in.
- **What it touches.** Files under your project's `.aictors/`, the documents you list in `.aictors/knowledge.json` if you add one (0.9 or later; read only), a fresh Chrome profile per run (deleted afterwards, unless an actor sets `persist_login`, which keeps its profile in `~/.aictors/profiles/`), and the URLs your checklists name. The browser reaches local and private addresses only for the exact origins of a checklist's URL and `local_base_url`.
- **No Aictors service.** The plugin needs no account and uses no hosted service: [cloud runs](https://github.com/turnout-labs/aictors/blob/main/docs/cloud.md) are a separate terminal command that you sign in for. The server sends nothing anywhere but the URLs your checklists name and, only if you set one, your hosted browser. What the actor reads on the page goes to ChatGPT, as with anything else in your session.

## More

- Eight real runs on well-known sites, and answers to common questions: [aictors.app](https://aictors.app)
- Full documentation, and Aictors Studio, the local app (`npx aictors studio`): [turnout-labs/aictors](https://github.com/turnout-labs/aictors#readme)
- Support: hello@turnoutlabs.ai
- Security: see [SECURITY.md](https://github.com/turnout-labs/aictors/blob/main/SECURITY.md)
- Licence: Apache-2.0

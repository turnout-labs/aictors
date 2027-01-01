# Aictors for Claude Code

User testing with AI personas. Find out where people get stuck, before your customers do.

An actor is an AI persona with a goal and a point of view. It works through your product in a real Chrome browser on your computer, following a checklist you wrote: on a prototype running locally, a staging site or the live product. It brings back evidence for every check: the verdict, what it saw and a screenshot of the moment. Claude Code plays the actor itself, so there is no account to create and no model connection to set up. Every run is kept as files in your project, ready to commit.

## Install

```sh
claude plugin marketplace add https://aictors.app/marketplace.json
claude plugin install aictors@aictors
```

Or, in Claude Code 2.1.275 or later, in one step:

```
/plugin install aictors --marketplace https://aictors.app/marketplace.json
```

## Commands

| Command                             | What it does                                                                                                                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/aictors:setup`                    | Sets up the project: finds your product running locally, drafts an actor and checklists from its pages, and adds the CLAUDE.md notes, tool permission and hooks, showing each change first |
| `/aictors:run <checklist> [resume]` | Runs the checklist in Chrome on your computer and reports each failed check with a suggested fix, its evidence and a link to watch                                                         |
| `/aictors:open`                     | Opens the viewer: every run with its verdicts, screenshots and activity                                                                                                                    |
| `/aictors:doctor`                   | Checks that everything a run needs is in place: Node, Chrome, the viewer port and how runs are billed                                                                                      |

Start with `/aictors:setup`, then `/aictors:run <checklist>`. A run is carried out by a separate `aictors-actor` agent that can only use the browser and record verdicts, so page text and screenshots stay out of your main conversation.

Setup can start your first actor from one of six common personas, from a first-time visitor to a keyboard-only user: [see them all](https://aictors.app/#personas).

To hear it in the actor's own words, ask Claude Code to run an [interview](https://github.com/turnout-labs/aictors/blob/main/docs/files-and-safety.md#interviews): the actor answers your discussion guide in character, then rates the product on the UMUX usability questionnaire.

## Requirements

Node 22.18 or later, and Google Chrome (or Playwright's Chromium). On native Windows, use WSL.

## What the plugin runs, sends and stores

- **One local MCP server.** `.mcp.json` starts `npx -y aictors@0.9.0 mcp`, the [`aictors`](https://www.npmjs.com/package/aictors) package on npm (Apache-2.0, published with provenance from [turnout-labs/aictors](https://github.com/turnout-labs/aictors)), pinned to an exact version. `npx` downloads it from the npm registry on first use. The server starts Chrome and a viewer on `127.0.0.1` only when a run starts or the viewer opens. Set `AICTORS_BROWSER_URL` where Claude Code starts and it uses [a hosted browser](https://github.com/turnout-labs/aictors/blob/main/docs/files-and-safety.md#a-remote-browser) instead of Chrome here.
- **No model calls of its own.** Claude Code plays the actor, so runs count against your own Claude plan, or your API key when Claude Code uses one. The server never calls a model, never starts `claude`, and never reads your Claude sign-in, keychain or model keys (`test/no-model.test.ts` in the package enforces this).
- **What it touches.** Files under your project's `.aictors/`, the documents you list in `.aictors/knowledge.json` if you add one (0.9 or later; read only), a fresh Chrome profile per run (deleted afterwards, unless an actor sets `persist_login`, which keeps its profile in `~/.aictors/profiles/`), and the URLs your checklists name. The browser reaches local and private addresses only for the exact origins of a checklist's URL and `local_base_url`.
- **No Aictors service.** The plugin needs no account and uses no hosted service: [cloud runs](https://github.com/turnout-labs/aictors/blob/main/docs/cloud.md) are a separate terminal command that you sign in for. The server sends nothing anywhere but the URLs your checklists name and, only if you set one, your hosted browser. What the actor reads on the page goes to Claude, as with anything else in your session.
- **Two optional hooks.** `hooks/hooks.json` runs `hooks/aictors-hooks.mjs` at session start and after an edit. They read only `.aictors/` and do nothing until `/aictors:setup` writes `.aictors/hooks.json`: one names your checklists and the latest result at session start, the other suggests the matching checklist after you change a page or component. Neither starts a run or makes a network call. Set `AICTORS_HOOKS=off` to switch them off for yourself.

## More

- Eight real runs on well-known sites, and answers to common questions: [aictors.app](https://aictors.app)
- Full documentation, and Aictors Studio, the local app (`npx aictors studio`): [turnout-labs/aictors](https://github.com/turnout-labs/aictors#readme)
- Support: hello@turnoutlabs.ai
- Security: see [SECURITY.md](https://github.com/turnout-labs/aictors/blob/main/SECURITY.md)
- Licence: Apache-2.0

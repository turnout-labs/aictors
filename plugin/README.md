# Aictors for Claude Code

See where your app fails a real person, before anyone else does.

An actor, an AI user with a goal and a point of view, runs your checklist in a real Chrome on your machine: localhost, staging or production. It brings back evidence for every check: the verdict, what it saw and a screenshot of the step. Your own Claude Code session plays the actor, so Studio needs no account and makes no model calls of its own. Every run is kept as files in your project, ready to commit.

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

| Command                             | What it does                                                                                                                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/aictors:setup`                    | Readies the project: finds the dev server, drafts an actor and checklists from your routes, and adds the CLAUDE.md notes, tool permission and hooks, each change shown before it is written |
| `/aictors:run <checklist> [resume]` | Runs the checklist in a local Chrome and reports each failed check with its evidence and a viewer link                                                                                      |
| `/aictors:open`                     | Opens the viewer: every run with its verdicts, screenshots and activity                                                                                                                     |
| `/aictors:doctor`                   | Checks Node, Chrome, the viewer port and how local runs are billed                                                                                                                          |

Start with `/aictors:setup`, then `/aictors:run <checklist>`. A run is carried out by the `aictors-actor` subagent, whose only tools are the local browser and run tools, so page text and screenshots stay out of your main conversation.

## Requirements

Node 22.18 or later, and Google Chrome (or Playwright's Chromium). On native Windows, use WSL.

## What the plugin runs, sends and stores

- **One local MCP server.** `.mcp.json` starts `npx -y aictors@0.1.0 mcp`, the [`aictors`](https://www.npmjs.com/package/aictors) package on npm (Apache-2.0, published with provenance from [turnout-labs/aictors](https://github.com/turnout-labs/aictors)), pinned to an exact version. `npx` downloads it from the npm registry on first use. The server starts Chrome and a viewer on `127.0.0.1` only when a run starts or the viewer opens.
- **No model calls.** The server never calls a model, never starts `claude`, and never reads your Claude sign-in, keychain or model keys (`test/no-model.test.ts` in the package enforces this). Runs count against your own Claude plan, or your API key when Claude Code uses one.
- **What it touches.** Files under your project's `.aictors/`, a fresh Chrome profile per run (deleted afterwards, unless an actor sets `persist_login`, which keeps its profile in `~/.aictors/profiles/`), and the URLs your checklists name. The browser reaches local and private addresses only for the exact origins of a checklist's URL and `local_base_url`.
- **Nothing leaves your machine.** There is no Aictors account or hosted service: a run sends nothing anywhere but the URLs your checklists name.
- **Two optional hooks.** `hooks/hooks.json` runs `hooks/aictors-hooks.mjs` at session start and after an edit. They read only `.aictors/` and do nothing until `/aictors:setup` writes `.aictors/hooks.json`: one names your checklists and the latest result at session start, the other suggests the matching checklist after you edit a UI file. Neither starts a run or makes a network call. Set `AICTORS_HOOKS=off` to switch them off for yourself.

## More

- Full documentation and the local app (`npx aictors studio`): [turnout-labs/aictors](https://github.com/turnout-labs/aictors#readme)
- Support: hello@turnoutlabs.ai
- Security: see [SECURITY.md](https://github.com/turnout-labs/aictors/blob/main/SECURITY.md)
- Licence: Apache-2.0

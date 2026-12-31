# <img src="https://raw.githubusercontent.com/turnout-labs/aictors/main/docs/brand/aictors-icon-512.png" alt="" width="36" height="36"> Aictors

[![CI](https://github.com/turnout-labs/aictors/actions/workflows/ci.yml/badge.svg)](https://github.com/turnout-labs/aictors/actions/workflows/ci.yml) [![Licence](https://img.shields.io/badge/licence-Apache--2.0-blue.svg)](./LICENSE)

AI persona user testing, inside your coding agent. Find out where an AI test user gets stuck. Website: [aictors.app](https://aictors.app).

An actor, an AI user with a goal and a point of view, runs your checklist in a real Chrome on your machine. It brings back evidence for every check: the verdict, what it saw and a screenshot of the step. Aictors is free and open source, and it runs on the coding agent or model connection you already have.

## Two ways to use it

**From your coding agent.** Install the Claude Code plugin, then ask for a run:

```sh
claude plugin marketplace add https://aictors.app/marketplace.json
claude plugin install aictors@aictors
```

In Claude Code, `/aictors:setup` writes the first actor and checklists, and `/aictors:run <checklist>` runs one. Your agent's session is the actor: the MCP server never calls a model of its own. Codex and other MCP clients start `npx aictors mcp`: [setup for each](docs/coding-agents.md).

**As a local app.** Open Aictors Studio in your browser:

```sh
npx aictors studio
```

Studio covers setup, actors and checklists, runs, the live view and results. It runs on your own model connection: an Anthropic API key, or an OpenAI-compatible endpoint such as OpenAI, OpenRouter, or a local model in Ollama or LM Studio. It never uses a Claude subscription.

Both read and write the same `.aictors/` files in your project, so a run your agent starts shows up in Studio, and every run is a file you can commit.

<img src="https://raw.githubusercontent.com/turnout-labs/aictors/main/docs/images/how-it-fits.svg" alt="Diagram: your coding agent (npx aictors mcp) and Aictors Studio (npx aictors studio) both read and write the .aictors/ folder in your project, and both drive Chrome on your machine. In the agent, your agent's session is the actor; in Studio, your model connection is.">

## The loop

Run a checklist, read what failed, fix it with your agent, run it again.

1. **Run it.** Watch the actor work through your app live, and stop it whenever you like.
2. **Read what failed.** A pass has to cite text or an element that is on the page, so every verdict comes with its evidence. A failure says what the actor did and what it saw, with the screenshot.
3. **Fix it and run again.** Hand the failure to your coding agent, then run it again. The runs list keeps every result.

Interviews work the same way: the actor answers a research guide in character and rates the product on the UMUX usability questionnaire.

## Inside Studio

A new project gets a guided setup on one page: Studio finds your dev server and your pages, drafts an actor and two to four checklists, and shows you every file before it writes anything. Checklists and actors are forms, checked by the same schemas a run reads the files with. Each one is a JSON file in `.aictors/`.

More on setup, the connection and run limits: [docs/studio.md](docs/studio.md).

## In Backsaw

[Backsaw](https://backsaw.app) can give its coding sessions the Aictors MCP server, so the agent working a task runs your checklists against its change before it opens the pull request.

## Reference

### Commands

```sh
npx aictors studio [dir]           # open Studio for a project (the default in a terminal; --port, --no-open)
npx aictors run <checklist>        # run one on your connection (--resume, --max-steps)
npx aictors mcp                    # the MCP server over stdio; your agent starts this
npx aictors view [dir]             # the read-only viewer over a project's .aictors/
npx aictors doctor                 # Node, Chrome, the viewer port, the project, and how local runs are billed
```

The MCP tools are listed in [docs/coding-agents.md](docs/coding-agents.md#tools).

### Files

```
.aictors/
  aictors.json              the app's local address, headless, screenshots and safety settings
  actors/<slug>.json        who the actor is
  checklists/<slug>.json    where it starts, what it does and the checks
  runs/<stamp>-<checklist>/ run.json, activity.jsonl, shots/<check>.png, steps/<n>.jpg
  interviews/<slug>.json    a research interview guide, with a UMUX questionnaire at the end
  interview-runs/<stamp>-<interview>/ each session's transcript and ratings
  .live/                    the running viewer's state (not committed)
```

Every field, and how a run is scored: [docs/files-and-safety.md](docs/files-and-safety.md).

### Safety

- Every run gets a fresh Chrome profile, deleted afterwards. Your own profile is never used.
- The browser reaches local and private addresses only for the app under test.
- On any other host, the tools refuse to pay, subscribe, create an account or type a password or card number (set `safety` to `off` when your app signs in on another domain).
- The viewer and Studio listen on `127.0.0.1` only and need the key from the printed link.

The full rules: [docs/files-and-safety.md#safety](docs/files-and-safety.md#safety).

### The policy line

Inside your agent, your agent session is the only model: the MCP server never calls a model, never starts an agent and never reads an agent's credentials. Studio runs use only a connection you configure, an Anthropic API key or an OpenAI-compatible endpoint (OpenAI, OpenRouter, or a local server such as Ollama or LM Studio). Your key stays in `~/.aictors/credentials.json`, readable by you only, and never reaches the page or the project. Nothing in this package uses a Claude subscription: no claude.ai login, no Claude Code credentials, no `claude` process. `test/no-model.test.ts` fails the build if any of that changes.

### Requirements

Node 22.18 or later, and Google Chrome (or Playwright's Chromium, from `npx playwright install chromium`).

## Contributing

Issues and pull requests are welcome: see [CONTRIBUTING.md](./CONTRIBUTING.md), and report security problems privately as [SECURITY.md](./SECURITY.md) describes.

For visual changes, see the [brand guide and design kit](docs/brand.md).

## Licence

[Apache-2.0](./LICENSE), copyright 2026 Turnout Labs Ltd. Aictors is a trademark of Turnout Labs Ltd.

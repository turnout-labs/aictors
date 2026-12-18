# Aictors Studio

Studio is the local app: `npx aictors studio` opens it in your browser for one project. This page covers setup, the model connection, and how a Studio run works. Back to the [README](../README.md).

```sh
npx aictors                           # in a terminal: the same as `studio` in this folder
npx aictors studio [dir]              # open Studio for a project (--port, --no-open)
npx aictors run <checklist>           # run one from the terminal on your connection (--resume, --max-steps)
```

## Guided setup

A project with no `.aictors/` yet starts with a short guided setup on one page, which does what `/aictors setup` does in Claude Code:

1. **Your app.** Studio reads `package.json` (the `dev`, `start` or `preview` script, a port flag, or the framework's default port) and shows, for example, "Next.js, `pnpm dev`, http://localhost:3000" with an edit field. It asks that one address whether the app is answering, and says plainly which command starts it if not.
2. **What it found.** The pages, read from the project's files (`app/`, `pages/`, `src/routes/`, `config/routes.rb`, `urls.py`, `routes/web.php`, or folders with an `index.html`), and who the product is for, from the README and one line from you.
3. **A draft.** With a model connection, one call drafts an actor and two to four checklists of 3 to 8 pass/fail checks (checked against the schemas, retried once if invalid, with the cost shown when known). Without one, templates for the sign-up, pricing, checkout and home pages you have, which you edit.
4. **A preview.** Every file is shown, and editable, before anything is written: `aictors.json`, the actor, the checklists and the `.gitignore` line. Studio writes only these, only under `.aictors/`, and never through a symlink. It does not edit your `CLAUDE.md` or `.claude/settings.json`: it shows the two lines to add, with copy buttons.
5. **A first run**, locally or in Claude Code.

On an Anthropic connection the draft step offers to research the audience on the web first: the model may search up to five times and folds what it learns into the actor's description and knowledge and into the checks. It sees the same context a normal draft does, and the searches are billed to your key. Other endpoints draft without it.

Your coding agent can do the same: the setup shows the prompt to paste for Claude Code or Codex, and Studio picks the files up when they appear. The editors check every field with the same schemas a run reads the files with and show what to fix beside the field.

## Connection

Set it in Settings: Anthropic (default model `claude-opus-5-5`, or `ANTHROPIC_API_KEY` from the environment) or an OpenAI-compatible endpoint with its model and key (`OPENAI_API_KEY` works too; Ollama and LM Studio on this machine need none). OpenRouter is one of the presets.

The key is kept in `~/.aictors/credentials.json`, readable by you only, never in the project, never in a log and never sent to the page, which hears only whether a key is set. Test connection makes one short call.

Studio never uses a Claude subscription: see [the policy line](../README.md#the-policy-line).

## A Studio run

A Studio run is the MCP run with a model on your connection in the agent's place: the same brief, browser tools, `evaluate_check` and `finish_run`, and the same files.

- It stops at 80 model calls or 3,000,000 tokens (the model is told to finish first).
- It shows calls, tokens and, where the provider reports it or the price is known, the cost so far.
- Stop ends it at the next step without another model call.
- Screenshots reach the model only when it asks for one.
- On Anthropic the prompt is cached and old page reads are cleared server side; on other endpoints old page reads are trimmed.
- The viewer's key never goes to the model.
- The system prompt and tool list are cached as a prefix shared by every run, so a run that starts soon after another reads them from the cache rather than paying for them again.

A finished run's page has Download report: the findings by severity with their evidence and screenshots, and the journey drawn as a map of the pages visited, as one HTML file that opens offline.

Studio runs one run at a time, in a browser on this machine.

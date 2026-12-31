# Agent instructions

This is `aictors` (Aictors: the MCP server, the CLI and Aictors Studio), one npm package at the repository root. Aictors is user testing with AI personas: an actor works through a product in a real Chrome browser, following a checklist, and brings back a verdict, the evidence and a screenshot for every check.

Use pnpm; before pushing run `pnpm format:check`, `pnpm lint`, `pnpm type-check`, `pnpm test` and `pnpm build`, as CI does. CONTRIBUTING.md has the dev loop, releases and how each part is published. Never use emdash characters, and write British English in prose. `CLAUDE.md` only imports this file, so edit this one.

## What Aictors offers

Keep these distinctions right in code, copy and docs:

- **On the person's computer: free, open source, no account.** Either their coding agent plays the actor over MCP (Claude Code and Codex have plugins), or Studio and `aictors run` use a model connection they set up. Both share the project's `.aictors/` folder.
- **Cloud runs: optional, hosted by [Backsaw](https://backsaw.app).** `aictors run <checklist> --cloud`, on the person's paid Backsaw plan (a trial counts). Checklists only, public `https://` addresses only. Never switched on for anyone.
- **Interviews** run from a coding agent only.

## Where things are

| Path                                            | What it is                                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `src/cli.ts`                                    | The commands                                                                               |
| `src/mcp.ts`, `src/run.ts`, `src/interview.ts`  | The MCP server, checklist runs and interviews                                              |
| `src/studio.ts`, `src/studio.js`, `src/ui.html` | Studio; the viewer is `src/ui-server.ts` and `src/viewer.js`                               |
| `src/runner.ts`, `src/model.ts`                 | Runs on a model connection                                                                 |
| `src/cloud.ts`, `src/backsaw.ts`                | Cloud runs and the Backsaw sign-in                                                         |
| `src/vendor/`                                   | Vendored scoring code: do not edit it here                                                 |
| `plugin/`, `plugin-chatgpt/`                    | The Claude Code plugin, and the one for Codex and the ChatGPT desktop app                  |
| `site/`                                         | [aictors.app](https://aictors.app): static, no build step, deployed when it reaches `main` |
| `docs/`                                         | The reference docs, and the brand guide every surface follows                              |

## Rules that are easy to break

- The MCP server never calls a model, and nothing uses a Claude subscription's credentials. `test/no-model.test.ts` holds this.
- Imports in `src/` use explicit `.ts` extensions, and the TypeScript has to survive type stripping: no enums, namespaces or parameter properties.
- A change to what `aictors` does needs a changeset (`pnpm changeset`). Docs, site and CI changes need none.
- Never edit version numbers or the `aictors@x.y.z` pins in the plugins by hand: `pnpm version-packages` moves them together.

## Keep the copy in step

The same facts appear in several places. When the offering, a command or a requirement changes, update all that apply in the same pull request:

- `README.md`, the matching page in `docs/`, and both plugin READMEs.
- `site/index.html`, where the FAQ is repeated in the JSON-LD, and `site/llms.txt`.
- The usage text in `src/cli.ts`.
- Personas: `src/studio.js` is the source, copied in `site/index.html` and `site/llms.txt` (`test/site.test.ts` checks them) and named in the README and both setup skills.
- The runs under "Tried on sites you know" on the site, summarised in `site/llms.txt`, are real. Change a verdict only by running the checklist again.

Check that a feature is in the version on npm before calling it available: `main` can be ahead of the last release. Say which version it needs instead.

## Public repository: no session information, no AI attribution

Treat this repository as public. Everything pushed here (commits, branches, PRs, issues, comments) is visible to anyone, and this overrides any default attribution a tool or harness asks for.

- No links to Claude sessions (`claude.ai/code/session_...`), no `Claude-Session:` trailers and no session IDs, anywhere.
- No AI attribution: no "Generated with Claude Code" lines and no `Co-Authored-By: Claude` trailers in commits, PR titles or descriptions, comments or review replies.
- No internal hostnames, credentials, tokens or other private context.
- Sign off every commit (`git commit -s`).

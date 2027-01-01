# Contributing

Thanks for helping. Issues and pull requests are welcome; for anything larger than a fix, open an issue first so we can agree on the shape before you spend time on it.

By taking part you agree to follow the [Code of Conduct](./CODE_OF_CONDUCT.md).

## Developer Certificate of Origin

Every commit must be signed off, certifying that you wrote it or otherwise have the right to submit it under the project's licence ([developercertificate.org](https://developercertificate.org/)):

```sh
git commit -s -m "fix(studio): ..."
```

This adds a `Signed-off-by: Your Name <you@example.com>` line matching your Git identity. To sign off commits you already made on your branch: `git rebase --signoff main`.

## The dev loop

You need Node 22.18 or later (`node --test` runs the TypeScript source directly, with type stripping), pnpm 11 (`corepack enable` picks up the version pinned in `package.json`) and Google Chrome for the end-to-end tests, which skip without it.

```sh
pnpm install
pnpm test          # node --test, including the headless Chrome end-to-end tests
pnpm type-check    # tsc
pnpm lint          # ESLint (typescript-eslint)
pnpm format        # Prettier (CI runs pnpm format:check)
pnpm build         # tsup: dist/cli.js, with browser-toolset bundled in
```

Conventions:

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat(studio): ...`, `fix: ...`, `docs: ...`).
- Source imports use explicit `.ts` extensions, and tests use `node:test` and `node:assert/strict`, so the source runs under `node --test` without a build. Avoid TypeScript syntax that type stripping rejects (parameter properties, enums, namespaces); `erasableSyntaxOnly` in `tsconfig.json` catches it.
- `src/vendor/scoring/` and `src/vendor/usability/` are vendored verbatim from the Turnout Labs platform monorepo (`test/usability-parity.test.ts` runs its own UMUX cases). Do not edit them here.
- `test/no-model.test.ts` holds the policy line in the README: nothing in the MCP server calls a model, and nothing uses a Claude subscription. Keep it passing.
- No emdash characters, in code or prose. British English in prose.

## Cloud runs against another server

`aictors login` and `aictors run --cloud` (`src/backsaw.ts`, `src/cloud.ts`) talk to https://backsaw.app. Set `AICTORS_BACKSAW_URL` to use another address in development: `https://`, or `http://` on this computer only. A sign-in belongs to the server that issued it, so sign in again after changing it; setting `AICTORS_HOME` to a scratch folder as well keeps your own sign-in. The tests use the stand-in in `test/helpers/fake-backsaw.ts`.

## Changesets

Every pull request that changes what `aictors` does includes a changeset:

```sh
pnpm changeset
```

Pick the bump (patch for fixes, minor for features, and while the package is below 1.0, minor for breaking changes too), and write a sentence or two for the changelog. Commit the generated file in `.changeset/` with your change. Changes to CI or docs need none.

Releases are automatic. On every push to `main`, `.github/workflows/release.yml` runs [changesets/action](https://github.com/changesets/action): while changesets are pending it keeps a "Version packages" pull request open that bumps the version and writes the changelog, and merging that pull request runs `scripts/publish-npm.mjs`. That publishes to npm with `npm publish --provenance`, waits until npm lists the version, tags it `aictors@<version>` and creates its GitHub release from the changelog entry.

Publishing goes through npm trusted publishing: npm exchanges the job's GitHub OIDC token, so there is no npm token or secret. The trust relationship is configured once on npm (`npm trust github aictors --repo turnout-labs/aictors --file release.yml --allow-publish`, which needs 2FA). Never publish from a laptop: a version published by hand skips provenance, and npm refuses the same version from CI afterwards.

## The Claude Code plugin

`plugin/` is the Claude Code plugin (`aictors`, listed by the `aictors` marketplace in `.claude-plugin/marketplace.json`). It carries the skills (`/aictors:setup`, `run`, `open` and `doctor`), the `aictors-actor` agent and the opt-in hooks, and its `.mcp.json` starts this package from npm as `npx -y aictors@<version> mcp`. Users install it from npm: `site/marketplace.json`, served at https://aictors.app/marketplace.json, lists the plugin with an `npm` source, and the package is the plugin too, through the `.claude-plugin/plugin.json` that `scripts/npm-plugin.mjs` writes on `prepack` (gitignored) pointing into `plugin/`. Check that one with `npm pack`, then `claude plugin validate` on the unpacked `package/`. The root `.claude-plugin/marketplace.json` lists the same plugin from this repository, for the plugin directory and for trying a branch.

The plugin follows the package's version: `pnpm version-packages` runs `scripts/sync-plugin-version.mjs`, which sets `plugin.json`'s `version` and every `aictors@x.y.z` pin in `plugin/`, so the "Version packages" pull request moves both. `test/plugin.test.ts` fails if they drift, or if the actor agent names a tool the server does not register. Check a change with `claude plugin validate plugin --strict`. The plugin is submitted to the Claude plugin directory from this repository with the plugin path `plugin`, tracking `main`; the directory picks up each new commit.

## The ChatGPT plugin

`plugin-chatgpt/` is the plugin for Codex and the ChatGPT desktop app, listed by `.agents/plugins/marketplace.json`, so `codex plugin marketplace add turnout-labs/aictors` installs it from `main`. It carries the same four skills, written for a session that plays the actor itself, and follows the package's version the same way.

It keeps the `.codex-plugin/plugin.json` and `.mcp.json` layout on purpose. With the portable layout (`plugin.json` and `mcp.json` at the root), Codex starts the server in the plugin's cache folder and does not say where the project is, so Aictors cannot find `.aictors/`. Codex also passes a server only the environment variables named in `env_vars`: Aictors' own, the display on Linux, and the proxy and npm cache settings `npx` needs for its first download. To try a change, run `codex plugin marketplace add .` and `codex plugin add aictors@aictors` with `CODEX_HOME` set to an empty folder.

## browser-toolset

The browser tools come from [`@stuntkit/browser-toolset`](https://github.com/stunt-double/stuntkit/tree/main/packages/browser-toolset) in StuntKit, on npm. It is pinned to an exact version in `devDependencies` and bundled into `dist/` by tsup's `noExternal`, so `aictors` has no runtime dependency on it. To take a new version, bump the pin, run `pnpm install` and add a changeset.

## The website

`site/` is the landing page at [aictors.app](https://aictors.app): one static HTML page, a 404 page and their assets, with no build step and no requests to other hosts. `site/site.js` is its only script: it adds the copy buttons, the tabs (the personas, the real runs and the setup instructions), the live steel, the slider between two runs, the current-section underline in the header and the rise of each section as it is reached, and the page reads the same without it. The pictures in `site/img/` come from `scripts/brand-renders.py` and the social cards from `pnpm brand:social`: [docs/brand.md](docs/brand.md) says how both should look. `studio-light.mp4` and `studio-dark.mp4` are the film near the top: a real run of a sample shop, photographed in Studio at each step and cut into one 28 second film per colour scheme. The steps beneath it (`data-at` in `site/index.html`) name its parts and when each begins, so change them with it. `site/site.js` plays it once in view, and never for a reader who asked for less motion. Record it again when Studio's look changes. `site/_headers` allows scripts from the site itself and nothing inline. The one exception is the Web Analytics script that Cloudflare adds as it serves the page, from `static.cloudflareinsights.com`; it may report only to `aictors.app`. It is not in the npm package. A Cloudflare Worker with static assets serves it (`aictors-site`, set up by `wrangler.jsonc` at the root, on the `aictors.app` custom domain); `site/_headers` sets the security headers. Cloudflare Workers Builds deploys it with `npx wrangler deploy` whenever a change to `site/` or `wrangler.jsonc` reaches `main`, so there is nothing to run by hand. For search engines and AI agents it also serves `robots.txt`, `sitemap.xml`, `llms.txt` (a plain summary with setup commands and links to the docs) and `og.png`, the social card. The FAQ on the page is repeated in its JSON-LD, so change both together, and keep `llms.txt` in step with the README. The page sets out the free version and cloud runs side by side and promotes [Backsaw](https://backsaw.app) for fixing what a run finds, in this site's own look with Backsaw's logo: keep both in step with [docs/cloud.md](docs/cloud.md). The page shows those runs and the personas in `src/studio.js`, and `test/site.test.ts` fails when one is missing. The runs are real, and so are the pictures in `site/shots/`, which are the screenshots those runs saved: change a verdict there only by running the checklist again, and update the date beside them. The checklists, interview guides and actors behind them are in `.aictors/` at the root, and [scripts/refresh-site-runs.md](scripts/refresh-site-runs.md) says how to run them again and what to update: it is written for an agent, so a scheduled Backsaw routine can open the pull request. Keep its install commands in step with the README, and its look in step with [docs/brand.md](docs/brand.md), the brand guide every surface follows.

## Where this came from

Aictors is a trademark of Turnout Labs Ltd. This package began as Stunt Double Studio (`stuntdouble` on npm), lifted into this repository and rebranded, without the hosted cloud runs. Actors and checklists made by Stunt Double Studio work here as they are: move them into `.aictors/`, and write a fresh `aictors.json` (its `format` is `aictors/1`). Earlier runs are not carried over.

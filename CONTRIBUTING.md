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

## browser-toolset

The browser tools come from [`@stuntkit/browser-toolset`](https://github.com/stunt-double/stuntkit/tree/main/packages/browser-toolset) in StuntKit, on npm. It is pinned to an exact version in `devDependencies` and bundled into `dist/` by tsup's `noExternal`, so `aictors` has no runtime dependency on it. To take a new version, bump the pin, run `pnpm install` and add a changeset.

## The cloud service

`cloud/` is the service behind `aictors run --cloud` ([docs/cloud.md](docs/cloud.md)): a Worker (`cloud/src/`), the runner in its container (`cloud/container/`) and its D1 migrations. It is not in the npm package, and it is deployed by whoever runs one, never by a release. It imports the runner and the schemas from `src/`, and `src/cloud-protocol.ts` is what the CLI, the Worker and the container agree on. `test/cloud.test.ts` runs the Worker in workerd with the container's runner in the test's own process, so neither Docker nor a Cloudflare account is needed.

## The website

`site/` is the landing page at [aictors.app](https://aictors.app): one static HTML file and its favicon, with no build step and no network requests. It is not in the npm package. A Cloudflare Worker with static assets serves it (`aictors-site`, set up by `wrangler.jsonc` at the root, on the `aictors.app` custom domain); `site/_headers` sets the security headers. Deploy with `pnpm dlx wrangler deploy` after a change. Keep its install commands in step with the README, and its look in step with [docs/brand.md](docs/brand.md), the brand guide every surface follows.

## Where this came from

Aictors is a trademark of Turnout Labs Ltd. This package began as Stunt Double Studio (`stuntdouble` on npm), lifted into this repository and rebranded, without its hosted cloud runs. Actors and checklists made by Stunt Double Studio work here as they are: move them into `.aictors/`, and write a fresh `aictors.json` (its `format` is `aictors/1`). Earlier runs are not carried over.

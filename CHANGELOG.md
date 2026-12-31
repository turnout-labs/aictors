# aictors

## 0.4.0

### Minor Changes

- [#29](https://github.com/turnout-labs/aictors/pull/29) [`3854cad`](https://github.com/turnout-labs/aictors/commit/3854cadb8cd98c8975a13fabdd01b39f2c3c53a0) Thanks [@mrprkr](https://github.com/mrprkr)! - Aictors has a plugin for Codex and the ChatGPT desktop app: `codex plugin marketplace add turnout-labs/aictors`, then `codex plugin add aictors@aictors`. In the Claude Code plugin, `/aictors:setup` starts from the common personas Studio offers, and the README covers hosted browsers.

## 0.3.0

### Minor Changes

- [#23](https://github.com/turnout-labs/aictors/pull/23) [`2f9b03d`](https://github.com/turnout-labs/aictors/commit/2f9b03df9f1d00646c125f98de25286fd430ca9d) Thanks [@mrprkr](https://github.com/mrprkr)! - Run in a hosted browser: set `AICTORS_BROWSER_URL` to the DevTools address of a Chrome that is already running, such as a Browserbase or Cloudflare Browser Run session (with `AICTORS_BROWSER_TOKEN` for a service that wants its key in a header), and Studio, `aictors run` and your coding agent use it instead of starting Chrome. See docs/files-and-safety.md.

## 0.2.0

### Minor Changes

- [#21](https://github.com/turnout-labs/aictors/pull/21) [`f375440`](https://github.com/turnout-labs/aictors/commit/f375440edfde6608ef5d7eb2c4cdb5185c11bc3a) Thanks [@mrprkr](https://github.com/mrprkr)! - Start a new actor in Studio from a common persona: first-time visitor, comparison shopper, returning customer, busy manager, cautious beginner or keyboard-only user. Choosing one fills in the form for you to edit and keeps anything you have already written.

## 0.1.2

### Patch Changes

- [#20](https://github.com/turnout-labs/aictors/pull/20) [`8041df3`](https://github.com/turnout-labs/aictors/commit/8041df3563a78a1f5cd662d599fa18945056af47) Thanks [@mrprkr](https://github.com/mrprkr)! - Aictors has a new look, in line with Turnout Labs. The mark is a symmetrical A with a person in its negative space. Studio, run reports and the plugin icon move to graphite, white and aluminium, with square corners, lighter type and one steel surface. Passed verdicts are now outlined in the text colour and failed ones are solid red.

- [#12](https://github.com/turnout-labs/aictors/pull/12) [`d1ddf5d`](https://github.com/turnout-labs/aictors/commit/d1ddf5d2aa89e4ea21a6760e4c8a5d979d77229c) Thanks [@mrprkr](https://github.com/mrprkr)! - Show findings and scored checks together in run reports, align Studio and reports with the shared design kit, and explain how to recover when Chrome and Chromium both fail to launch.

- [#10](https://github.com/turnout-labs/aictors/pull/10) [`9c3a40d`](https://github.com/turnout-labs/aictors/commit/9c3a40db3a6dff2351d30c5fa40de482d6d08cf6) Thanks [@mrprkr](https://github.com/mrprkr)! - Rewrite the wording in Studio, the viewer and the documentation for designers and design teams, in one voice: "your product" on "your computer", an actor that "plays" a role, and sentence case throughout. Studio and the viewer now show the Claude Code commands as they are typed, `/aictors:run <checklist>` and `/aictors:setup`.

- [#19](https://github.com/turnout-labs/aictors/pull/19) [`989e7a3`](https://github.com/turnout-labs/aictors/commit/989e7a3633a47e0f4780313faf553b71bc123cd6) Thanks [@backsaw](https://github.com/apps/backsaw)! - The aictors.app landing page shows how Aictors fits together, links to the package on npm and walks through an example checklist and its result.

- [#17](https://github.com/turnout-labs/aictors/pull/17) [`cc3e70d`](https://github.com/turnout-labs/aictors/commit/cc3e70d4f2c88ddee895d496b778bee02b99241e) Thanks [@mrprkr](https://github.com/mrprkr)! - Studio's form fields use the shared design tokens: the same height and spacing as other controls, readable placeholder text, and the standard focus ring.

## 0.1.1

### Patch Changes

- [#6](https://github.com/turnout-labs/aictors/pull/6) [`b4fdfaa`](https://github.com/turnout-labs/aictors/commit/b4fdfaa5ccaa91ddbb2b620b4c934027f189031a) Thanks [@mrprkr](https://github.com/mrprkr)! - The first release published from CI through npm trusted publishing, with provenance.

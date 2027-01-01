# aictors

## 0.9.0

### Minor Changes

- [#69](https://github.com/turnout-labs/aictors/pull/69) [`5dfeb52`](https://github.com/turnout-labs/aictors/commit/5dfeb520b252f6d82d915903d0185e04c7654141) Thanks [@mrprkr](https://github.com/mrprkr)! - Actors can use knowledge from your project. Add `.aictors/knowledge.json` to choose which documents can be looked up and by which actors. Those actors can then search them with `recall_knowledge` and keep what they learn for later runs with `save_knowledge`, in checklists and interviews alike. Document sections and notes form a graph, searched by word on your computer with no model call. `aictors knowledge [query]` shows what an actor would find. It is off until you add the file.

## 0.8.0

### Minor Changes

- [#63](https://github.com/turnout-labs/aictors/pull/63) [`4bd2a65`](https://github.com/turnout-labs/aictors/commit/4bd2a654996290b00ff59f1c9a2681b769644377) Thanks [@mrprkr](https://github.com/mrprkr)! - A failed check now comes with a suggested fix: the actor says what to change, and Studio, the report and the terminal lead with it, then show the evidence. `evaluate_check` needs a `fix` with a failed verdict, and `run.json` gains an optional `fix` on a result, so older runs read as before. A failed check now reads "Fix" and is counted as "to fix" in Studio and the report, where a run's outcome still reads "failed", and Studio's "Needs attention" group is now "To fix" and "Not judged". `finish_run` and `aictors run` list failed checks under `To fix:`, where they said `Failed:`, each with its suggested fix and then its evidence.

- [#63](https://github.com/turnout-labs/aictors/pull/63) [`bb0d927`](https://github.com/turnout-labs/aictors/commit/bb0d9279c1043c25d49a8748c0857111b07bf5f2) Thanks [@mrprkr](https://github.com/mrprkr)! - Aictors Studio now looks and reads like aictors.app: the same type, buttons, tabs, stamps and copyable commands, with checklists and actors shown as a list beside their detail. The guided setup is three steps named as on the site, and ends on your first run. To connect Codex, Settings and the setup now lead with the Codex plugin, as the site and the docs do.

### Patch Changes

- [#65](https://github.com/turnout-labs/aictors/pull/65) [`65665b9`](https://github.com/turnout-labs/aictors/commit/65665b9a3347b42abce8cbe19a6d53564ddd1cc8) Thanks [@mrprkr](https://github.com/mrprkr)! - The help text and Studio's Settings say that cloud runs come with a paid Backsaw plan, now that they are on for all of them.

- [#59](https://github.com/turnout-labs/aictors/pull/59) [`9ec96f6`](https://github.com/turnout-labs/aictors/commit/9ec96f6d98d279e9ab67a57df620a20f21ed3fb3) Thanks [@mrprkr](https://github.com/mrprkr)! - Studio's header sets "Aictors Studio" as one name on one baseline, without the mark beside it.

## 0.7.0

### Minor Changes

- [#53](https://github.com/turnout-labs/aictors/pull/53) [`363b7cc`](https://github.com/turnout-labs/aictors/commit/363b7cce9bd18dc3b9f845c314c3d2466b0b837a) Thanks [@mrprkr](https://github.com/mrprkr)! - Run an interview on your own model connection: `aictors interview <interview>`, with `--resume` and `--max-steps` as for a checklist. Until now an interview needed a coding agent. The session is written to `.aictors/interview-runs/` like any other.

## 0.6.0

### Minor Changes

- [#44](https://github.com/turnout-labs/aictors/pull/44) [`3a69c29`](https://github.com/turnout-labs/aictors/commit/3a69c297210e11c2791c43b9ad38223b9f4285dd) Thanks [@mrprkr](https://github.com/mrprkr)! - A run on your computer with blocked or unjudged checks no longer reads as passed. When nothing failed but a scored check was not judged, for example because a bot check replaced the page, the run is now `inconclusive` in `finish_run`, `run.json`, Studio and the report, and `aictors run` exits with 1. Checks skipped by their run condition do not count, and a run with a failure that decides it still reads `failed`.

## 0.5.1

### Patch Changes

- [#36](https://github.com/turnout-labs/aictors/pull/36) [`7936dde`](https://github.com/turnout-labs/aictors/commit/7936dded45ab788a1834d9fe924557854146cac0) Thanks [@mrprkr](https://github.com/mrprkr)! - Going back from a page that is still loading no longer waits for it to be measured, so a page that redirects itself cannot change where the actor lands.

## 0.5.0

### Minor Changes

- [#34](https://github.com/turnout-labs/aictors/pull/34) [`6accff1`](https://github.com/turnout-labs/aictors/commit/6accff19bbf030b5bf56b70d5fa06d9f4e050510) Thanks [@mrprkr](https://github.com/mrprkr)! - Sign in with Backsaw from Studio's Settings as well as with `aictors login`, and see which projects this computer is connected to there or with `aictors whoami`. It is for cloud runs: runs on your computer still need no account.

- [#26](https://github.com/turnout-labs/aictors/pull/26) [`4d2d94b`](https://github.com/turnout-labs/aictors/commit/4d2d94b71150b8678b6b1d00116474b838c4a949) Thanks [@mrprkr](https://github.com/mrprkr)! - Run a checklist in a browser hosted by Backsaw: `aictors login`, then `aictors run <checklist> --cloud`. The run uses your Backsaw plan's browser minutes and AI allowance, needs no model connection, and its results are written to `.aictors/runs/` like any other. `--url` points it at another public address, such as a preview deployment, `--project` picks the Backsaw project, and `aictors logout` signs out. It is for Backsaw projects with hosted checklists turned on. See docs/cloud.md.

- [#34](https://github.com/turnout-labs/aictors/pull/34) [`51693c0`](https://github.com/turnout-labs/aictors/commit/51693c02efd10761ff5f31b7bec6ae193e05770a) Thanks [@mrprkr](https://github.com/mrprkr)! - Runs are measured and compared. The browser records load speed, layout shift, form fields and accessibility problems on each page of your product, and Studio's new Compare and Measured tabs, the downloadable report and `finish_run` show what was fixed, what broke and which numbers moved outside their usual range.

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

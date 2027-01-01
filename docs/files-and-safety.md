# Files, scoring and safety

The reference behind the proof: where Aictors keeps things, how a run is scored, what the browser measures and what an actor is not allowed to do. Back to the [README](../README.md).

## Files

Everything lives in the `.aictors/` folder in your project, and everything but `.live/` is meant to be committed, so your team shares the same actors, checklists and results:

```
.aictors/
  aictors.json          {"format": "aictors/1", "local_base_url": "http://localhost:3000", "headless": false,
                             "model_screenshots": "on_request", "safety": "third_party"}
  actors/<slug>.json        name, description, system_prompt, knowledge, persist_login
  checklists/<slug>.json    name, actor, url, instructions, checks (each with a stable key), pass_threshold, ...
  runs/<stamp>-<checklist>/ run.json, activity.jsonl, audits.json, shots/<check>.png, steps/<n>.jpg
  interviews/<slug>.json    name, actor, url, research_brief, usability_scale, sections of questions and tasks
  interview-runs/<stamp>-<interview>/ interview.json, activity.jsonl, steps/<n>.jpg
  knowledge.json            which documents can be looked up, and by which actors (optional)
  knowledge/<slug>.json     a note: title, content, page, related, source, saved_at
  .live/                    the viewer's address and key, Studio's address and key (studio.json), the latest frame, the stop flag
```

Actors and checklists are strict JSON: a file with a missing or unknown field is not run, and Studio and `start_run` name each field to fix. A file may carry a `cloud` object of ids (from files made by Stunt Double Studio, which Aictors grew out of): it is kept as it is and never read.

A run on your computer swaps the site in a checklist's URL for `local_base_url`, so one checklist covers your local copy here and the public address elsewhere.

A Studio run's `run.json` says which model it ran on: `runner` gains `model` (`{"provider": "anthropic", "id": "claude-opus-5-5"}`) and, once it finishes, `usage` (`steps`, `input_tokens`, `output_tokens`, `cache_read_tokens`, `cost_usd`). Both are optional, so older files read as before.

A [cloud run](cloud.md) has `runner.kind` `cloud`, with `run_id` and `url`, its page in Backsaw. It keeps no step pictures, so it has no `steps/` folder and its activity lines name no `shot`. It has no `audits.json` either, so its pages have no load or accessibility numbers.

A failed result in `run.json` also carries `fix`: one or two sentences, at most 300 characters, on what to change so the check would pass, written by the actor as it records the verdict. It is optional, so older files read as before, and a result without one shows its evidence alone. A cloud run has it when Backsaw sends it. Fixes need Aictors 0.8 or later.

`activity.jsonl` has a line per tool call (`at`, `tool`, `input`, `text`). Since `run.json` revision 2, a browser step's line also has:

- `ms`: how long the step took.
- `page`: the page's `url` (without its query or fragment, which can carry a sign-in code) and `title` after the step.
- `waits`: each time the step waited on the page, as `{"kind": "navigation" | "load", "ms": 812}`. Fixed pauses (the `wait` tool, the settle after an action) are left out, so the longest wait is the product's.
- `shot`: for a step that moves the page, a small JPEG of the viewport, `steps/0001.jpg` and on. Steps that only read the page (`read_page`, `find`, `get_page_text`, `screenshot`) and steps that type (`type`, `form_input`) keep none, so a typed value never reaches a committed picture.

Any of these is left out when the browser could not say. `run.json` keeps `"format": "aictors.run/1"` and adds `"revision": 2`, so earlier viewers still read the run; a file with no `revision` is revision 1.

## Interviews

An interview is a discussion guide the actor answers in character. Ask your coding agent to run it, or run `aictors interview <interview>` on your own model connection (`--resume` and `--max-steps` work as they do for a checklist). It exits 0 when every item has an answer. Either way, the actor calls `start_interview`, an `answer_item` per item, `rate_usability`, then `finish_interview`.

```json
{
  "name": "First visit",
  "actor": "shopper",
  "url": "https://shop.example.com/",
  "research_brief": "Do first-time visitors trust the checkout?",
  "usability_scale": "umux",
  "sections": [
    {
      "title": "Buying",
      "intro": "Have a look around first.",
      "items": [
        { "type": "task", "prompt": "Find the cheapest mug and add it to your basket." },
        { "prompt": "How confident would you feel paying here?" }
      ]
    }
  ]
}
```

- An item is a `question` (the default) or a `task`, which the actor does in the browser before answering. `expected_evidence` is optional.
- The actor is never shown `research_brief`: it is for you, and knowing what you are looking for would colour the answers.
- `usability_scale` is `umux` (the default), `umux_lite` or `none`. After the last item the actor rates each statement from 1 (strongly disagree) to 7 (strongly agree) with a reason. The statements and the scoring come from `src/vendor/usability/`: UMUX on its 0 to 100 scale, UMUX-Lite converted to the SUS scale, and a grade on the Sauro-Lewis curve.
- `browser_config` works as on a checklist, and `local_base_url` swaps the origin the same way. The statements still name the product from `url` (its host), never `localhost`.

A session is written to `interview-runs/<stamp>-<interview>/`, not `runs/`, so viewers that read `runs/` as checklist runs never list it as unreadable. `interview.json` (`"format": "aictors.interview/1"`) holds the guide as it was asked, a `transcript` entry per answer (`section`, `item`, `type`, `prompt`, `answer`, `at`), the `usability` ratings (`scale`, `ratings` of `item`, `rating` and `reason`, `answered_at`) and the `summary`. Only the ratings are stored: the score is worked out when the file is read, so a scoring fix applies to old sessions too. `activity.jsonl` and `steps/` are as for a run. The viewer serves them at `/api/interview-runs` and `/api/interview-runs/<id>`, each with its score. `finish_interview` always ends the session, as `finish_run` does: `completed` means it finished rather than stopped, and the transcript says how far it got. Answers are self-reported: the actor speaks for itself, and nothing else checks what it says.

## Project knowledge

An actor normally knows only what its own file says. With project knowledge it can also look things up in your documents, and keep what it learns for later runs. Needs Aictors 0.9 or later, and is off until you add `.aictors/knowledge.json`:

```json
{
  "format": "aictors.knowledge/1",
  "include": ["README.md", "docs/**"],
  "actors": ["returning-customer"]
}
```

- `include` is a list of globs from the project root (the two above are the default). Only documents are read: `.md`, `.mdx`, `.markdown`, `.txt`, `.rst` and `.adoc`. Hidden folders, `node_modules`, links and files over 256 KB are left out.
- `actors` names who can use it. Choose people who would know the product, such as a returning customer. A first-time visitor who has read your documents no longer shows you where first-time visitors get stuck.

`npx aictors knowledge` says what was found, and `npx aictors knowledge <words>` searches it as an actor would.

**How it works.** The sections of your documents and the notes form a graph, joined by headings, links, `related` notes and notes about the same page. `recall_knowledge` finds the sections that match the words asked for, then follows those joins to what belongs with them. It matches words rather than meaning: it uses no embeddings, because Aictors never calls a model from your coding agent. The model playing the actor rephrases instead. The documents are read on each search, so there is no index to build or commit.

**Notes.** `save_knowledge` writes `.aictors/knowledge/<slug>.json`. A note saved in a run carries the page it is about and its `source` (`run` and `actor`). You can write your own, without a `source`: a run never replaces those. Notes are committed like everything else here, so review them as you would any change, and never keep a password in one. A note can repeat what a page said, so treat the notes from testing a site you do not control with care.

**What it changes.** Something looked up is never evidence: a pass still has to point to the page. `run.json` records `knowledge`, a hash of what could be looked up, and runs where it differs are not counted as alike when [comparing](#measurements-and-comparing-runs), so a saved note or an edited document starts a new usual range.

**Where it goes.** What an actor looks up goes to the model playing it: your coding agent, or your own model connection. Cloud runs do not use project knowledge, and it is not sent to Backsaw.

## Scoring

The actor records its own verdicts, which is what "self-judged" means on a run. To keep it honest, a pass must point to text or an element that is on the page at that moment, and the screenshot is saved with it. A failed verdict must also say what to change. That fix is the actor's suggestion, not a measurement, so Studio and the report label it "Suggested fix" and show the evidence beneath it.

A check is one of three types:

- **Pass or fail.** The default.
- **Weighted.** Counts towards a score, by its weight. A negative weight is a penalty.
- **Observation.** Something to record, such as an order total. It never fails a run.

A checklist with no weighted checks has no score: it passes only when every pass/fail check passes, and its `pass_threshold`, which applies to weighted checks only, is not used. `start_run` and `finish_run` say so, and the viewer shows the count with the same sentence.

A run ends with one of three outcomes:

- **`failed`.** A pass/fail check failed, a check set to stop the run failed, or a weighted check failed and the score is below the threshold. Checks that were not judged do not change this.
- **`passed`.** Every scored check that applied was judged, and nothing above failed the run.
- **`inconclusive`.** Nothing failed the run, but at least one scored check was blocked or never judged (`error` in `run.json`), for example because a bot check replaced the page. The score, if there is one, covers only the checks that were judged.

A check skipped by its run condition did not apply, so it does not make a run inconclusive, and neither does an observation nobody could record. `aictors run` exits with 0 only when the outcome is `passed`.

The scoring code is in `src/vendor/scoring/`, vendored from the Turnout Labs platform. The rule that a run with unjudged checks cannot pass is added for runs on your computer, in `scoreLocalRun` (`src/run.ts`). A cloud run keeps the outcome Backsaw gives it. Runs recorded before this rule keep the outcome in their `run.json`.

## A remote browser

A run can use a Chrome that is already running instead of starting one here: a hosted browser from Browserbase, Cloudflare Browser Run or any service that gives you a DevTools address, with whatever saved sign-in, proxy location and recording that service offers.

```sh
# Browserbase: the connect address of a session you created, with its key in it
AICTORS_BROWSER_URL='wss://connect.browserbase.com/?signingKey=...' npx aictors run checkout

# Cloudflare Browser Run: the key goes in a header, so it has a variable of its own
AICTORS_BROWSER_URL='wss://api.cloudflare.com/client/v4/accounts/<id>/browser-run/devtools/browser?keep_alive=600000' \
AICTORS_BROWSER_TOKEN='...' npx aictors run checkout
```

`AICTORS_BROWSER_TOKEN` is sent as `Authorization: Bearer <token>` when connecting. Set it only when the service asks for one; without `AICTORS_BROWSER_URL` it is refused.

It works for Studio, `aictors run` and your coding agent alike: set the variables where that command starts (for an agent, in the environment of its MCP server). An address for one session needs setting afresh for the next; Cloudflare's, above, opens a new browser for each run, with no sign-in. Allow for pauses while the model thinks: a service may end a session that is idle for longer than its limit (`keep_alive`, in Cloudflare's).

- **The address and the token are secrets.** The address usually carries a key, so both come from the environment only: Aictors never saves them, shows them or sends them to a model. Error messages and `aictors doctor` name the browser's host and nothing more. The address has to be `wss://`, except for a browser on this computer.
- **Your product needs a public address.** A hosted browser cannot reach `localhost`, so a run whose address is local or private stops before it starts. Point `local_base_url` at a preview deployment, or leave it out to use the checklist's own URL.
- **The browser is used as it is.** The run works in the browser's default context and its first tab, with whatever that session is signed in to. No profile is kept here, so `persist_login` changes nothing: keep the sign-in with the service. The viewport and touch come from the checklist; the locale, the proxy and `headless` are up to the remote browser. Use one set aside for testing, never the Chrome you browse with.
- **The same safety rules apply**, to every tab, pop-up and redirect.
- **When the run ends, Aictors disconnects.** It does not close the browser or its tabs, so when the session ends is up to the service: Cloudflare's stays open, and counts as browser time, until its `keep_alive` runs out. Its recording is ready only then. End the session with the service if you want it over sooner.

## Measurements and comparing runs

While a checklist run goes, the browser measures each page of your product, with no model involved, while the actor is thinking. The numbers kept are from before the actor first acts on the page, so they do not depend on what it did there. It writes `audits.json` (`"format": "aictors.audits/1"`). Each entry in `pages` has:

- `url`, without its query or fragment, and `at`.
- `load`: time to first byte, the largest content shown (`lcp_ms`) and layout shift (`cls`). It is `null` for a page reached without a document load, such as a client-side route.
- `fields`: visible form fields, and how many are required.
- `issues`: the WCAG A and AA rules the page breaks, found by [axe-core](https://github.com/dequelabs/axe-core): the rule, its impact, axe-core's own description and how many elements break it. No text or markup from your page is kept. It is `null` when the check could not run.

Only the product under test is measured (its address, with or without `www.`), never another site, and up to 50 pages a run. What is inside a frame, such as an embedded card form, is not counted. Neither is content shown later at the same address, such as the second step of a one-page checkout. On a very large page the accessibility check may not finish. Automated accessibility checks find only some of the problems people meet, so none found does not mean there are none.

Steps, pages visited, times the actor went back, fields filled in and time spent waiting are counted from `activity.jsonl`, so runs made since the log began recording each step's page have them too.

A page still loading its content when the actor goes on is recorded with `"settled": false` and no numbers, since half a page would look fast and free of problems. It happens when content is slow, when the actor acts within a moment of arriving, when a page holds a request open from the start (a long poll), and when an analytics service Aictors does not know never answers. An app that only asks for its content a couple of seconds after going quiet can still be measured too early. A page that answers with an HTTP error is not recorded.

Measuring never makes an action wait for content, so it does not change what the actor clicks. It normally adds nothing to an action; one that comes while a large page is being checked can wait up to about 1.5 seconds. Leaving a page by its address, or finishing on it, can wait about 3 seconds for its content, and longer on a very large page. When a stopped run is resumed, each page is measured again as the actor reaches it.

A run is compared with the finished run of the same checklist before it, or one you pick. The actor is an AI model, so two runs of a product that has not changed still differ a little. Aictors would rather say it does not know than call that a change:

- A number's **usual range** comes from up to ten earlier runs like this one, besides the one it is compared with: the same actor, address, model, screen, instructions, project knowledge, browser and checks, with the same results. It takes at least five of them, and the range is wider than those runs alone, to allow for chance.
- A number is **better** or **worse** only when the run it is compared with was inside that range, this one is outside it, and the two are well apart.
- **Within the usual range** does not prove nothing changed: with only a few earlier runs, or a product whose speed varies a lot, even a page twice as slow can fall inside it. A big change you made yourself among those earlier runs widens it too. More runs since then make it sharper.
- Otherwise it is **unclear**: too few runs like this one, or the two did not cover the same ground. An actor that gave up early took fewer steps, and that is not an improvement.
- An accessibility problem found by only one of the two runs is **new** or **resolved**, or, when earlier runs show it on and off, **comes and goes**. How many elements it affects is recorded, but not judged.
- A check whose wording changed is marked as reworded, not as fixed or broken.
- A run that was stopped and resumed holds more than one attempt, so its steps are not compared.

Two things the comparison cannot see: an edit to the actor's own description, and a change of model inside your coding agent, which tells Aictors its name but not its model. Runs on a model connection do record the model.

## Safety

- Every run gets a fresh Chrome profile, deleted afterwards (unless it uses [a remote browser](#a-remote-browser)). An actor with `persist_login` keeps its own profile in `~/.aictors/profiles/<project>/<actor>` (the project as a short hash of its path, so two projects with the same actor name never share cookies), never yours.
- The browser reaches local and private addresses only for the product you are testing: the exact origins (scheme, host and port) of the checklist's URL and `local_base_url`. The rule holds however the browser gets there, by a link, a script, a popup, a frame or a redirect; a redirect's request is still sent, but the page is cleared before any tool reads it.
- With `safety` at `third_party` (the default), on any other site the actor refuses to pay, subscribe, create an account or type a password or card number. Set it to `off` when your product signs in on another domain.
- The viewer listens on `127.0.0.1` only (port 4747, or the next free one), answers only to its own Host header, needs the key from the printed link (kept as an HttpOnly, SameSite=Strict cookie), sends no CORS headers and serves files from `.aictors/` only. Its one control is Stop.
- Studio is the same viewer with editing and runs added, and keeps every one of those rules. Each write also needs Studio's own `Origin` and a JSON body. Values from files and replies are shown as text, and only `http(s)` addresses become links.

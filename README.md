# <img src="https://raw.githubusercontent.com/turnout-labs/aictors/main/docs/brand/aictors-icon-512.png" alt="" width="36" height="36"> Aictors

[![CI](https://github.com/turnout-labs/aictors/actions/workflows/ci.yml/badge.svg)](https://github.com/turnout-labs/aictors/actions/workflows/ci.yml) [![Licence](https://img.shields.io/badge/licence-Apache--2.0-blue.svg)](./LICENSE)

User testing with AI personas. Find out where people get stuck, before your customers do. Website: [aictors.app](https://aictors.app).

Aictors sends an AI persona through your product in a real browser, the way a new customer would. You get back what tripped them up, with a screenshot of the moment. It's free and open source, it works on a prototype on your laptop, a staging site or the live product, and it uses the coding agent or AI model you already have. Runs on your computer need no account.

It doesn't replace testing with real people. It catches the obvious friction first, so your time with real people goes on the questions only they can answer.

## What you get

- **The problems your customers would hit, before they hit them.** A hidden delivery charge, a pricing page that never mentions refunds, a menu you can't reach by keyboard.
- **Proof you can show your team.** Every finding comes with what the persona tried, what they saw and a screenshot of the moment. No arguing over opinions.
- **Answers in minutes.** A run takes about a minute. No recruiting, no scheduling, no waiting for the next round of research.
- **Nothing new to buy or learn.** It uses the coding agent or AI model you already have, and Studio drafts your first personas and checklists for you.
- **A before and after.** Fix the problem, run it again and watch the fix turn into a pass.

## Even great sites trip people up

Eight real runs on public pages of well-known sites, made on 31 December 2026 with the starter personas, a coding agent playing the actor, without signing up. Five of the eight found something to fix: six improvements out of 34 checks. Explore each run, with its evidence, at [aictors.app/#demo](https://aictors.app/#demo).

| Site    | Persona            | Result | UMUX | What to improve                                                                            |
| ------- | ------------------ | ------ | ---- | ------------------------------------------------------------------------------------------ |
| Slack   | Cautious beginner  | 3 of 5 | 45.8 | Explain the technical terms on each plan card; say how to cancel and whether refunds apply |
| Shopify | Comparison shopper | 4 of 5 | 75.0 | Say whether a yearly payment is refunded if you cancel                                     |
| Figma   | Comparison shopper | 3 of 4 | 70.8 | Give the free plan's file limit as a number                                                |
| Notion  | Keyboard-only user | 3 of 4 | 75.0 | Add a skip link as the first stop for the keyboard                                         |
| Stripe  | Comparison shopper | 3 of 4 | 75.0 | Say what volume qualifies for custom pricing                                               |
| Vercel  | Busy manager       | 4 of 4 | 83.3 |                                                                                            |
| Linear  | First-time visitor | 4 of 4 | 95.8 |                                                                                            |
| GitHub  | Keyboard-only user | 4 of 4 | 100  |                                                                                            |

UMUX is a usability score out of 100, here from a short interview with the same persona on the same task: its own rating of those pages, not a measure of the whole product. An improvement means that persona could not find or do something on that day. Sites change, so a run today may differ. Aictors is not affiliated with these companies, and their names belong to their owners.

## Try it in one command

One command, and you're watching your first run. It runs on your computer, with the coding agent or AI model you already use. No account, nothing to buy.

**In Aictors Studio.** A local app in your browser. Run this in your project folder:

```sh
npx aictors studio
```

A new project starts with a guided setup on one page: Studio finds your product running locally and the pages in it, drafts an actor and two to four checklists, and shows you every file before it saves anything. After that, you edit actors and checklists as forms, watch each run live and read the results. Studio needs a model connection of your own: an Anthropic API key, or an OpenAI-compatible endpoint such as OpenAI, OpenRouter, or a local model in Ollama or LM Studio. It never uses a Claude subscription. More on setup, the model connection and run limits: [docs/studio.md](docs/studio.md).

**From Claude Code.** Claude Code plays the actor itself, so there is nothing extra to connect:

```sh
claude plugin marketplace add https://aictors.app/marketplace.json
claude plugin install aictors@aictors
```

`/aictors:setup` writes your first actor and checklists, and `/aictors:run <checklist>` runs one.

**From Codex or the ChatGPT desktop app.** The same plugin, with your agent playing the actor. Ask in your own words, such as "Set up Aictors in this project":

```sh
codex plugin marketplace add turnout-labs/aictors
codex plugin add aictors@aictors
```

**From any other MCP client.** Point it at `npx -y aictors mcp`: [setup for each](docs/coding-agents.md).

Every way in keeps everything in the same `.aictors/` folder in your project, so a run your agent starts shows up in Studio, and every run is a file you can commit and share with your team.

<img src="https://raw.githubusercontent.com/turnout-labs/aictors/main/docs/images/how-it-fits.svg" alt="Diagram: your coding agent (npx aictors mcp) and Aictors Studio (npx aictors studio) both read and write the .aictors/ folder in your project, and both drive Chrome on your computer. In the agent, your agent plays the actor; in Studio, your model connection does.">

## How it works

1. **Personas and user journeys, created automatically.** Studio or your coding agent looks at your product and drafts a persona and the journeys to try, as plain sentences such as "Shipping cost is shown before payment". You start by editing, not from a blank page.
2. **Watch your aictors perform.** An actor is a persona with a goal and a point of view, such as a first-time shopper or a busy finance manager. It uses your product in a real Chrome browser on your computer. You can watch live and stop whenever you like.
3. **Know exactly what to fix.** Each failed check comes with a suggested fix, one or two sentences on what to change, and the evidence behind it: what the actor tried, what it saw and a screenshot of the moment. A pass has to point to text or an element that is on the page.

## Fix it, run it again, watch it pass

Start from the suggested fix: make the change yourself or hand it to your coding agent, then run the same checklist again to see whether the check now passes. Suggested fixes need Aictors 0.8 or later. Each run is compared with the ones before it: which checks were fixed or broke, and which numbers moved further than they usually do.

While the actor works, the browser takes its own measurements: steps, times it went back, load speed, layout shift, form fields and accessibility problems on each page. They are measured, not judged by the model. Comparisons and these measurements need Aictors 0.5 or later.

Rather not fix it yourself? Hand it to [Backsaw](https://backsaw.app). Tell it what you need in plain words: it builds the change, can run your checklists against it, and brings back a pull request for you to approve.

## Free or in the cloud

Aictors is free on your computer for as long as you like. When you would rather not run the browser yourself, send the same checklists to the cloud. Either way, results land in the same `.aictors/` folder.

|                     | Free, on your computer                         | Cloud, hosted by Backsaw                                                                         |
| ------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Account             | None                                           | Your Backsaw account                                                                             |
| Browser             | Chrome on your computer                        | Hosted, with no Chrome to install                                                                |
| Who plays the actor | Your coding agent or your own model connection | Backsaw, on your plan's AI allowance                                                             |
| What it can reach   | Anything Chrome can open, `localhost` included | Public `https://` addresses, such as preview deployments                                         |
| Signed-in pages     | The actor signs in                             | With a sign-in saved once in Backsaw, on paid plans (not for runs started from the command line) |
| Run history         | Files in your project                          | Kept in Backsaw too, with a replay of each run                                                   |
| Pull requests       | Ask your coding agent to run them              | Checked on each preview before it merges                                                         |
| Checklists          | Yes                                            | Yes                                                                                              |
| Interviews          | Yes                                            | Set up and run in Backsaw, not with `--cloud`                                                    |

`aictors run <checklist> --cloud` runs a checklist in a browser hosted by [Backsaw](https://backsaw.app) instead of on your computer, and brings the results back to `.aictors/runs/` like any other run. You sign in with your Backsaw account, and the run uses your Backsaw plan's browser minutes and AI allowance, so there is no model connection to set up.

```sh
npx aictors login
npx aictors run checkout --cloud
```

Cloud runs need Aictors 0.5 or later, and a project on a paid Backsaw plan (a trial counts). Your checklist, its actor and the text of the pages it visits go to Backsaw. What a cloud run can and cannot do: [docs/cloud.md](docs/cloud.md).

## Built to be trusted

- **Proof, not opinion.** A pass has to point at something on the page. A check to fix comes with a screenshot of what the actor saw, and its fix is labelled as a suggestion.
- **Your model, nobody else's.** It only ever uses the agent, key or Backsaw plan you chose.
- **Your browser stays yours.** Every run gets a fresh Chrome profile that's deleted afterwards.
- **No accidental purchases.** On any site that isn't yours, it won't pay, sign up or type a password.

Your actors, checklists and runs are plain files in your project. The detail on each is under [Safety](#safety) and [Which AI model it uses](#which-ai-model-it-uses).

## Going deeper

### A checklist

A checklist is a small file in `.aictors/checklists/`. Studio or your coding agent drafts it for you, and it is yours to edit:

```json
{
  "name": "Checkout",
  "actor": "first-time-shopper",
  "url": "http://localhost:3000",
  "instructions": "Buy the cheapest mug as a guest. Stop at the payment step.",
  "checks": [
    {
      "key": "guest-checkout",
      "description": "Guest checkout needs no account",
      "type": "pass_fail",
      "on_failure": "stop"
    },
    {
      "key": "shipping-early",
      "description": "Shipping cost is shown before payment",
      "type": "pass_fail"
    },
    {
      "key": "order-total",
      "description": "Record the order total",
      "type": "informational"
    }
  ]
}
```

`npx aictors run checkout` runs it on your model connection, and `/aictors:run checkout` runs it in Claude Code.

### Personas to start from

You do not have to write your first actor from scratch. Studio's **New actor** form and `/aictors:setup` start from six common personas, for you to make your own. The actor file behind each is in the Studio demo at [aictors.app/#demo](https://aictors.app/#demo).

| Persona            | What it tends to find                         |
| ------------------ | --------------------------------------------- |
| First-time visitor | Unclear first screens and missing next steps  |
| Comparison shopper | Hidden costs and vague terms                  |
| Returning customer | Familiar tasks that have moved or slowed down |
| Busy manager       | Steps that waste time                         |
| Cautious beginner  | Jargon, unlabelled icons and missing help     |
| Keyboard-only user | Controls you cannot reach without a mouse     |

### Interviews

You can also run an interview, with `npx aictors interview <interview>` on your model connection or by asking your coding agent: the actor answers your discussion guide in character, then rates the product on the UMUX usability questionnaire. [How interviews work](docs/files-and-safety.md#interviews).

### Project knowledge

An actor who would know your product, such as a returning customer, can look things up in your project's own documents and keep notes for later runs. You choose the documents and the actors in `.aictors/knowledge.json`. It is off until you do, so a first-time visitor stays one. Needs Aictors 0.9 or later. [How project knowledge works](docs/files-and-safety.md#project-knowledge).

## Reference

### Commands

```sh
npx aictors studio [dir]           # open Studio for a project (the default in a terminal; --port, --no-open)
npx aictors run <checklist>        # run a checklist on your model connection (--resume, --max-steps)
npx aictors run <checklist> --cloud # run it in a browser hosted by Backsaw (--url, --project, --max-steps)
npx aictors interview <interview>  # run an interview on your model connection (--resume, --max-steps)
npx aictors login                  # sign in to Backsaw, for cloud runs (--no-open); also `logout` and `whoami`
npx aictors knowledge [query]      # what actors can look up in this project, or a search of it (0.9 or later)
npx aictors mcp                    # the MCP server; your coding agent starts this for you
npx aictors view [dir]             # a read-only viewer for a project's runs
npx aictors doctor                 # checks Node, Chrome, the viewer port, the project, how runs are billed and your Backsaw sign-in
```

`login`, `logout`, `whoami` and `--cloud` need Aictors 0.5 or later.

The tools your coding agent gets are listed in [docs/coding-agents.md](docs/coding-agents.md#tools).

### Files

```
.aictors/
  aictors.json              your product's local address, and the browser, screenshot and safety settings
  actors/<slug>.json        who the actor is
  checklists/<slug>.json    where the actor starts, what it does and the checks
  runs/<stamp>-<checklist>/ run.json, activity.jsonl, audits.json, shots/<check>.png, steps/<n>.jpg
  interviews/<slug>.json    a discussion guide, with a UMUX questionnaire at the end
  interview-runs/<stamp>-<interview>/ each session's transcript and ratings
  knowledge.json, knowledge/ what actors can look up, and the notes they keep (optional)
  .live/                    what the viewer needs while it is open (not committed)
```

Every field, and how a run is scored: [docs/files-and-safety.md](docs/files-and-safety.md).

### Safety

- Every run gets a fresh Chrome profile, deleted afterwards. Your own profile, with your history and sign-ins, is never used.
- The browser reaches local and private addresses only for the product you are testing.
- On any other site, the actor refuses to pay, subscribe, create an account or type a password or card number (set `safety` to `off` when your product signs in on another domain).
- The viewer and Studio are open to this computer only (`127.0.0.1`) and need the key from the link they print.

The full rules: [docs/files-and-safety.md#safety](docs/files-and-safety.md#safety).

### Which AI model it uses

On your computer, Aictors only ever uses a model you chose.

- **In your coding agent**, the agent plays the actor. Aictors never calls a model of its own, never starts an agent and never reads an agent's credentials.
- **In Studio**, runs use only the connection you set up: an Anthropic API key or an OpenAI-compatible endpoint (OpenAI, OpenRouter, or a local server such as Ollama or LM Studio). Your key stays in `~/.aictors/credentials.json`, readable by you only, and never reaches the page or the project.
- **In a cloud run** (`--cloud`), Backsaw runs the actor on your Backsaw project's AI allowance. Your own model connection is not used or sent.

Nothing in this package uses a Claude subscription: no claude.ai sign-in, no Claude Code credentials, no `claude` process. `test/no-model.test.ts` fails the build if any of that changes.

### Account

Only cloud runs need one: your Backsaw account, signed in from Studio's Settings or with `npx aictors login`. Everything else works without signing in. What signing in allows, and where it is kept: [docs/studio.md](docs/studio.md#backsaw-account).

### Requirements

Node 22.18 or later, and Google Chrome (or Playwright's Chromium, from `npx playwright install chromium`), on macOS, Linux or Windows (with WSL). To run in a hosted browser instead, such as Browserbase or Cloudflare Browser Run, set `AICTORS_BROWSER_URL` to its DevTools address: [a remote browser](docs/files-and-safety.md#a-remote-browser).

## Contributing

Issues and pull requests are welcome: see [CONTRIBUTING.md](./CONTRIBUTING.md), and report security problems privately as [SECURITY.md](./SECURITY.md) describes.

For visual changes, see the [brand guide and design kit](docs/brand.md).

## Licence

[Apache-2.0](./LICENSE), copyright 2027 Turnout Labs Ltd. Aictors is a trademark of Turnout Labs Ltd.

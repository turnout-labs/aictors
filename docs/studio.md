# Aictors Studio

Aictors Studio is one local app for the whole loop: it drafts a persona and the journeys to try, you watch your actor perform, and you know exactly what to fix. `npx aictors studio` opens it in your browser for one project. This page covers the guided setup, the model connection and how a Studio run works. Back to the [README](../README.md).

```sh
npx aictors                           # in a terminal: the same as `studio` in this folder
npx aictors studio [dir]              # open Studio for a project (--port, --no-open)
npx aictors run <checklist>           # run a checklist from the terminal on your model connection (--resume, --max-steps)
npx aictors interview <interview>     # run an interview the same way
```

To run a checklist in a browser hosted by Backsaw instead, add `--cloud`: [cloud runs](cloud.md).

## Guided setup

A project with no `.aictors/` folder yet starts with a short guided setup on one page, in the same three steps as the website. It does what `/aictors:setup` does in Claude Code.

1. **Personas and user journeys, created automatically.** Studio works out where your product runs and shows it, for example "Next.js, `pnpm dev`, http://localhost:3000", with a field to change it. It checks that the address answers, and names the command that starts it if not. It lists the pages it found and asks one optional question: who should try it. Then **Draft my checklists** drafts your first actor and two to four checklists of 3 to 8 pass/fail checks. With a model connected that is one call, and the cost is shown when it is known; without one, the drafts start from templates for the sign-up, pricing, checkout and home pages you have. With a model you can still choose **Start from templates instead**. You then see the draft in plain words and every file underneath (`aictors.json`, the actor, the checklists and the `.gitignore` line), and can edit any of them before anything is saved. Studio writes only these, only inside `.aictors/`, and never through a symlink.
2. **Watch your aictors perform.** You choose which checklist runs first when there is more than one, and one button starts the run and opens it live. **Skip for now** leaves the run for later and takes you to your checklists. If you use Claude Code instead, this step shows the command to run and the two things to add yourself: Studio never edits your `CLAUDE.md` or `.claude/settings.local.json`.
3. **Know exactly what to fix.** The run page: every finding comes with what the actor tried, what it saw and a screenshot.

Where it looks: `package.json` for the `dev`, `start` or `preview` script, a port flag or the framework's default port; and `app/`, `pages/`, `src/routes/`, `config/routes.rb`, `urls.py`, `routes/web.php` or folders with an `index.html` for the pages.

On an Anthropic connection, the first step offers to look up your audience on the web first: the model may search up to five times and uses what it learns in the actor's description and knowledge and in the checks. The searches are billed to your key. Other connections draft without it.

Your coding agent can do the setup instead: Studio shows what to paste into Claude Code or Codex, and picks the files up when they appear.

## Checklists and actors

Checklists and Actors each show a list beside the one you have picked. A checklist shows its checks with the verdict each got on its last run, and the buttons to run or edit it.

## New actors

**New actor** offers common personas to start from: a first-time visitor, a comparison shopper, a returning customer, a busy manager, a cautious beginner and a keyboard-only user. Choosing one fills in the form for you to edit, keeps anything you have already written, and saves nothing until you do. Personas already in your project are left out.

## Project knowledge

An actor can look things up in your project's documents, and keep notes between runs, once you name it in `.aictors/knowledge.json`. Needs Aictors 0.9 or later. Studio has no form for it yet: [how to switch it on](files-and-safety.md#project-knowledge). On a model connection, what the actor looks up is sent to that provider.

## Model connection

A Studio run needs an AI model to play the actor. Choose one in Settings, under Model:

- **Anthropic**, with your API key (the default model is `claude-opus-5-5`; `ANTHROPIC_API_KEY` from the environment works too).
- **An OpenAI-compatible endpoint**, with its model and key (`OPENAI_API_KEY` works too). OpenAI, OpenRouter, Ollama and LM Studio are one click each, and Ollama and LM Studio on this computer need no key.

Your key is kept in `~/.aictors/credentials.json`, readable by you only. It is never saved in the project, never written to a log and never sent to the page, which is told only whether a key is set. **Test the model** makes one short call to check it works.

Studio never uses a Claude subscription: see [which AI model it uses](../README.md#which-ai-model-it-uses).

## Backsaw account

Optional, and needs Aictors 0.5 or later. Runs on this computer do not need an account: signing in is for [cloud runs](cloud.md), started with `aictors run <checklist> --cloud`. Aictors contacts Backsaw only when you sign in, or when you are signed in and open Settings or use the commands below.

**Sign in with Backsaw** in Settings opens Backsaw in your browser, where you sign in as you usually do and approve the connection. From a terminal:

```sh
npx aictors login      # sign in (--no-open prints the address without opening it)
npx aictors whoami     # the projects this computer is connected to
npx aictors logout     # sign out
```

- You need to be an owner or operator of at least one Backsaw project.
- The connection acts as you: it can do whatever your role on each project allows, including making changes. Aictors uses it to read the names of your projects and to start, follow and stop your cloud runs.
- The sign-in is kept in `~/.aictors/credentials.json`, readable by you only. It is never saved in a project, and never sent to the page, the actor or a model.

## A Studio run

A Studio run works the same way as a run from your coding agent, with the model on your connection playing the actor: the same brief, the same browser, the same checks and the same files.

What you see:

- **Live progress.** The run page follows the actor as it goes, with each verdict as it is recorded, and a suggested fix with each failed check.
- **What to fix** (0.8 or later). On a finished run: one list of the failed checks, each with its suggested fix and the start of its evidence, and each opening its check, where the fix comes first, then the evidence and the screenshot. They are the actor's suggestions, so read each against its evidence.
- **Usage.** Model calls, tokens and the cost so far, where the provider reports it or the price is known.
- **Stop.** Ends the run at the next step, without another model call.
- **Compare** (0.5 or later). On a finished run: what was fixed, what broke and which numbers moved since the run before, or any earlier run you pick.
- **Measured** (0.5 or later). What the browser measured along the way, for the whole run and for each page.
- **Download report.** On a finished run: what to fix, then the findings by severity with their evidence and screenshots, a suggested fix on each check to fix, the comparison and measurements, and the journey drawn as a map of the pages visited, in one HTML file that opens offline and is easy to share.

Limits and costs:

- A run stops at 80 model calls or 3,000,000 tokens (the model is told to finish first).
- Screenshots are sent to the model only when it asks for one.
- The instructions every run shares are cached, so a run that starts soon after another does not pay for them again. On Anthropic, old page reads are cleared on the server; on other endpoints they are trimmed.
- The viewer's key is never sent to the model.

Studio does one run at a time, in a browser on this computer or in [a remote one](files-and-safety.md#a-remote-browser).

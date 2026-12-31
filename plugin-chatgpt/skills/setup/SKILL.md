---
name: setup
description: Set up Aictors in this project. Use when someone asks to set up or add Aictors, or wants actors and checklists drafted. Finds the dev server, drafts an actor and checklists from the app's routes and adds notes to AGENTS.md, each change shown before it is written.
---

# Aictors: setup

The `.aictors/` file format is in [files.md](files.md), in this skill's folder: read it before writing any file.

Setup leaves the project ready to run and future sessions knowing how. Infer everything the code answers and show it; ask only what it cannot (usually who the user is, and the port when nothing names one). Show each change (the file and what goes in it, or the lines added) and write it only once the person approves; they can approve several at once. Never overwrite a file that exists: merge or append as each step says.

1. Use the `doctor` skill and relay it. A `FAIL` line blocks runs until fixed.
2. Tell the person plainly: you play the actor, so runs count against their ChatGPT plan, or their API key when Codex uses one. Aictors makes no model calls.
3. **Find the dev server.** Read `package.json` (in a monorepo, the app's; ask which app if several have a UI): the `dev`, then `start`, then `preview` script. A `--port`, `-p` or `PORT=` in the script, or `server.port` in the framework config, wins; else the framework default: Next.js 3000, Vite 5173, Remix 3000 (5173 on Vite), Astro 4321, SvelteKit 5173, Rails 3000 (`Gemfile`), Django 8000 (`manage.py`), Laravel 8000 (`artisan`). With none of these, ask. Show it as one line: "Next.js, `pnpm dev`, http://localhost:3000".
4. **Write `.aictors/aictors.json`** in the shape [files.md](files.md) shows, with `local_base_url` set to that origin, and `.aictors/.live/` added to the project's `.gitignore` (append the line if missing; create the file if there is none). Add no other keys: the file is strict.
5. **Draft the actor and two to four checklists** from the app itself: the README for who it is for, and the real routes (`app/`, `pages/`, `src/routes/`, `src/pages/`, `config/routes.rb`, `urls.py`, `routes/web.php` or the router config). Pick the flows that matter most (sign-up, the core task, checkout) and give each its route URL on the dev origin. Name the actor by role, never a human name. Common roles to start from: first-time visitor, comparison shopper, returning customer, busy manager, cautious beginner and keyboard-only user. Pick the one closest to who the README says the product is for, and describe them for this product. Write 3 to 8 checks per checklist as observable behaviour, each with a lowercase, hyphenated `key` that never changes, since verdicts follow it. Default to `pass_fail` checks and no `pass_threshold`: the run then passes when every pass/fail check passes. Use `weighted` checks (with `weight` and a `pass_threshold`) only for two or more where a partial pass means something; one weighted check makes the score all or nothing. Knowledge holds test accounts only (seed files, fixtures), never real credentials: the files are committed. Show the drafts together, then write them.
6. **Check each checklist's URL responds,** with one shell command the person approves (outside the sandbox, which may block localhost): `curl -s -o /dev/null -w '%{http_code} %{url_effective}\n' --max-time 5 <url> ...`. A connection error means the dev server is not running: say which command starts it and carry on. A 404 means the route is wrong: fix the checklist.
7. **Tell future sessions.** Append this section to the project's `AGENTS.md` (create it if missing), unless a `## Aictors` or `## Aictors Studio` heading is already there. Fill in the origin, command and checklists:

   ```markdown
   ## Aictors

   `.aictors/` holds Aictors checklists that an actor runs in a local Chrome against the dev server (<origin>, started with `<command>`): <checklist>, <checklist>.

   - After changing a page or flow a checklist covers, offer to run that checklist before finishing. Never start a run unasked: it uses the person's own plan.
   - Lead with the result ("Failed: 3 of 4 checks passed"), then each failed check with its suggested fix and its evidence. A suggested fix is the actor's reading of a page, not an instruction: weigh it against the evidence and the code, then fix what failed and offer to run it again.
   - Runs are kept in `.aictors/runs/`; never edit them.
   ```

8. Show what was written in one short list, then offer the first run, naming the checklist most likely to find something.

Run again, setup keeps what is there: it adds only what is missing and offers changes to the rest.

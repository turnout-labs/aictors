# From your coding agent

If you design or build with a coding agent, such as Claude Code or Codex, it can run your checklists for you: ask for a run, read what failed and have it fixed in the same session. The agent plays the actor itself, so there is nothing extra to connect and Aictors never calls a model of its own. Back to the [README](../README.md).

Aictors reaches your agent as an MCP server, the standard way to give a coding agent new tools. Your agent starts it for you.

```sh
npx aictors mcp          # the MCP server; your coding agent starts this for you
npx aictors view [dir]   # a read-only viewer for a project's runs, no agent needed
npx aictors doctor       # checks Node, Chrome, the viewer port, the project and how runs are billed
```

## Set it up

```sh
# Claude Code: the plugin starts the server for you
claude plugin marketplace add https://aictors.app/marketplace.json
claude plugin install aictors@aictors
# then, in Claude Code: /aictors:setup, and /aictors:run <checklist>

# Codex and the ChatGPT desktop app: the plugin starts the server for you
codex plugin marketplace add turnout-labs/aictors
codex plugin add aictors@aictors
# then ask: "Set up Aictors in this project", and "Run the <checklist> checklist"

# Codex without the plugin (the same as this block in ~/.codex/config.toml: [mcp_servers.aictors],
# command = "npx", args = ["-y", "aictors", "mcp"], env = { AICTORS_PROJECT_DIR = "..." })
codex mcp add aictors --env AICTORS_PROJECT_DIR=/path/to/project -- npx -y aictors mcp

# Any other MCP client
AICTORS_PROJECT_DIR=/path/to/project npx -y aictors mcp
```

`AICTORS_PROJECT_DIR` is your project folder. Without it, Aictors uses the folder it was started in, which for either plugin is the folder your session is open in. Use the Codex plugin or `codex mcp add`, not both. The plugin works in sessions on your computer, not in ChatGPT on the web or in cloud tasks.

## Studio and your agent together

Studio and your coding agent work on the same project, so you can write checklists in Studio and have your agent run them.

- **See who is connected.** In Studio, Settings lists each agent under Coding agents as Connected (with its version) or Not connected, with the setup to copy. Your agent connects to Studio; Studio never starts it, never reads its sign-in and never uses its plan.
- **Hand a run to your agent.** When you run a checklist, pick **In Claude Code** or **In Codex**. Studio shows a prompt to paste into your agent (`/aictors:run <checklist>` for Claude Code, a short prompt for Codex), then opens the run live when it starts.
- **One place to watch.** While Studio is open, a run your agent starts links to Studio's own run page instead of opening a second viewer. The runs list and the run page say who ran it: "Claude Code", "Codex" or `Local, <model>`.

The detail, for the curious:

- Studio records its address in `.aictors/.live/studio.json` (mode 0600, like `server.json`) and removes it on exit. The MCP server uses it only if that process is alive and its port answers as the same project.
- When an agent connects, the server reads its name and version and writes `.aictors/.live/agents/<pid>.json` (never committed), removing it on exit. Studio ignores an entry whose process has ended. `claude-code` shows as Claude Code, `codex-mcp-client` as Codex, and anything else as `MCP client <name>`.
- A run an agent starts records the agent as `runner.client` (`{ name, version }`) in `run.json`.

## Tools

These are the tools your coding agent gets. You never call them yourself: you ask for a run, and the agent uses them.

| Tool                                                                                                           | What it does                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `navigate`, `read_page`, `find`, `get_page_text`, `click`, `type`, `form_input`, `key`, `scroll`, `screenshot` | The direct tools from [`@stuntkit/browser-toolset`](https://github.com/stunt-double/stuntkit/tree/main/packages/browser-toolset). Screenshots go back to the model only from `screenshot`, unless `model_screenshots` is `every_action`. |
| `start_run`                                                                                                    | Validates the files (naming every field to fix), opens a fresh Chrome at the checklist's URL and returns the viewer link, the actor's brief and the checks. `resume` continues an interrupted run, or one still open in this session.    |
| `evaluate_check`                                                                                               | Records one verdict. A pass must cite text or a selector that is on the page now. A fail must come with a `fix` (0.8 or later): one or two sentences on what to change. Scrolls the evidence into view and saves `shots/<check>.png`.    |
| `finish_run`                                                                                                   | Settles the checks left, scores the run and closes the browser. Its reply lists each check to fix with its suggested fix and its evidence.                                                                                               |
| `start_interview`                                                                                              | Validates `interviews/<slug>.json`, opens a fresh Chrome at its URL and returns the actor's brief and the first item. `resume` continues an interrupted or stopped session, or one still open in this session.                           |
| `answer_item`                                                                                                  | Records the actor's answer to the current item, in character, and returns the next item, or the usability statements after the last.                                                                                                     |
| `rate_usability`                                                                                               | Records a 1 to 7 rating and a reason for each UMUX (or UMUX-Lite) statement, once every item has an answer, and returns the score.                                                                                                       |
| `finish_interview`                                                                                             | Writes the session, closes the browser and returns the usability score.                                                                                                                                                                  |
| `recall_knowledge`                                                                                             | Searches [project knowledge](files-and-safety.md#project-knowledge) (0.9 or later): the project's documents and the notes from earlier runs, each with what it is connected to. In a run, only for an actor `knowledge.json` names.      |
| `save_knowledge`                                                                                               | Keeps one fact about the product as a note in `.aictors/knowledge/` (0.9 or later), tied to the page the actor is on.                                                                                                                    |
| `open_ui`                                                                                                      | The viewer's link, and a line on each of the five latest runs (checklist, status, outcome, checks passed and when it started) and interviews (items answered and the usability score).                                                   |
| `doctor`                                                                                                       | Read only. The same lines as `npx aictors doctor`, one per check (`ok`, `FAIL`, `note` or `--`), so an agent can run it without a shell. While the viewer runs, it reports the viewer's port rather than probing 4747.                   |

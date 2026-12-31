---
name: doctor
description: Check that Aictors can run on this computer. Use when Aictors tools are missing or a run will not start. Checks Node, Chrome, the viewer port and the project.
---

# Aictors: doctor

Call `doctor` from the `aictors` server and relay its lines. Its last line is about Claude Code's billing: leave it out, and say instead that Aictors makes no model calls, so runs use the person's own ChatGPT plan or API key.

Only if this session has no `doctor` tool, run `npx -y aictors@0.8.0 doctor` in the project folder. It starts Chrome, so ask for approval to run it outside the sandbox. If all the tools are missing, the `aictors` server did not start: check Node 22.18 or later and `npx`, then `/mcp` in Codex. The first start downloads the package from npm and can take a while.

Aictors needs a session on this computer: it cannot run in ChatGPT on the web or in a cloud task. If the project line names the wrong folder, open the session in the project's own folder.

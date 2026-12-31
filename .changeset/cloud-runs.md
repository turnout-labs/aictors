---
'aictors': minor
---

Run a checklist in a browser hosted by Backsaw: `aictors login`, then `aictors run <checklist> --cloud`. The run uses your Backsaw plan's browser minutes and AI allowance, needs no model connection, and its results are written to `.aictors/runs/` like any other. `--url` points it at another public address, such as a preview deployment, `--project` picks the Backsaw project, and `aictors logout` signs out. It is for Backsaw projects with hosted checklists turned on. See docs/cloud.md.

---
'aictors': minor
---

A failed check now comes with a suggested fix: the actor says what to change, and Studio, the report and the terminal lead with it, then show the evidence. `evaluate_check` needs a `fix` with a failed verdict, and `run.json` gains an optional `fix` on a result, so older runs read as before. A failed check now reads "Fix" and is counted as "to fix" in Studio and the report, where a run's outcome still reads "failed", and Studio's "Needs attention" group is now "To fix" and "Not judged". `finish_run` and `aictors run` list failed checks under `To fix:`, where they said `Failed:`, each with its suggested fix and then its evidence.

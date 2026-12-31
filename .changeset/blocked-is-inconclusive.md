---
'aictors': minor
---

A run on your computer with blocked or unjudged checks no longer reads as passed. When nothing failed but a scored check was not judged, for example because a bot check replaced the page, the run is now `inconclusive` in `finish_run`, `run.json`, Studio and the report, and `aictors run` exits with 1. Checks skipped by their run condition do not count, and a run with a failure that decides it still reads `failed`.

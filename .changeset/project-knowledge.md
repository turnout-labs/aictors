---
'aictors': minor
---

Actors can use knowledge from your project. Add `.aictors/knowledge.json` to choose which documents can be looked up and by which actors. Those actors can then search them with `recall_knowledge` and keep what they learn for later runs with `save_knowledge`, in checklists and interviews alike. Document sections and notes form a graph, searched by word on your computer with no model call. `aictors knowledge [query]` shows what an actor would find. It is off until you add the file.

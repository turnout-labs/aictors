-- API tokens. Only a token's SHA-256 is kept.
CREATE TABLE tokens (
  hash TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

-- The index of runs. Their files are in R2, under <workspace>/<id>/.
CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  checklist TEXT NOT NULL,
  url TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL,
  outcome TEXT,
  error TEXT,
  last TEXT,
  steps INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX runs_by_workspace ON runs (workspace, created_at DESC);

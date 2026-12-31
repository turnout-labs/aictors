import type { RunContainer } from './run-container.ts';

export type Env = {
  DB: D1Database;
  RESULTS: R2Bucket;
  RUNS: DurableObjectNamespace<RunContainer>;
  /** Runs one workspace may have going at once. */
  MAX_CONCURRENT_RUNS: string;
  /** A run still going after this long is stopped. */
  MAX_RUN_MINUTES: string;
};

// Reads a run's measurements off disk, for the server, the report and finish_run.

import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { compareRuns, type Comparison, earlierRuns, runsToMeasure } from './compare.ts';
import { readRun, readRuns, type Run } from './files.ts';
import { AuditsSchema, type MeasuredRun, measureRun, type PageAudit } from './metrics.ts';
import type { ActivityLine } from './report.ts';

/**
 * Whether an id is a plain folder name, as readRun asks. An id can come from
 * inside a cloned run.json, where `../../x` would read outside `runs/`.
 */
const isFolderName = (id: string): boolean => /^[\w.-]+$/.test(id) && !id.startsWith('.');

/** Far more than a run writes. A file past this is not one of ours. */
const MAX_FILE_BYTES = 20_000_000;

/**
 * A file in a run's folder, or null. Only a regular file in a real folder: run
 * folders come with cloned repositories, and reading through a link such as
 * `audits.json -> /dev/stdin` would never return.
 */
async function readRunFile(root: string, id: string, name: string): Promise<string | null> {
  if (!isFolderName(id)) return null;
  const dir = join(root, 'runs', id);
  try {
    if (!(await lstat(dir)).isDirectory()) return null;
    const file = await lstat(join(dir, name));
    if (!file.isFile() || file.size > MAX_FILE_BYTES) return null;
    return await readFile(join(dir, name), 'utf8');
  } catch {
    return null;
  }
}

/** A run's activity log. A line that does not parse (a crash mid-write) is left out. */
export async function readActivity(root: string, id: string): Promise<ActivityLine[]> {
  const text = (await readRunFile(root, id, 'activity.jsonl')) ?? '';
  return text.split('\n').flatMap((line) => {
    try {
      const parsed: unknown = JSON.parse(line);
      return parsed && typeof parsed === 'object' ? [parsed as ActivityLine] : [];
    } catch {
      return [];
    }
  });
}

/** The pages measured during a run, or null when it has no readable audits.json. */
export async function readAudits(root: string, id: string): Promise<PageAudit[] | null> {
  const text = await readRunFile(root, id, 'audits.json');
  if (text === null) return null;
  try {
    return AuditsSchema.parse(JSON.parse(text)).pages;
  } catch {
    return null;
  }
}

export async function measuredRun(root: string, run: Run): Promise<MeasuredRun> {
  const [activity, audits] = await Promise.all([
    readActivity(root, run.id),
    readAudits(root, run.id),
  ]);
  // Runs resumed before run.json said so still have it in their log.
  const resumed =
    run.resumed || activity.some((line) => line.tool === 'start_run' && line.text === 'Resumed');
  return {
    run: resumed ? { ...run, resumed } : run,
    metrics: measureRun(activity, audits),
    audits,
  };
}

/**
 * A run against `baseId`, or by default the finished run of the same checklist
 * before it. Null when there is nothing to compare with.
 */
export async function compareWith(
  root: string,
  run: Run,
  baseId?: string
): Promise<Comparison | null> {
  // The folder's name, not the id inside run.json: it is where the files are.
  const all = (await readRuns(root)).flatMap((e) => ('run' in e ? [{ ...e.run, id: e.id }] : []));
  const earlier = earlierRuns(run, all);
  let base: Run | undefined = earlier[0];
  if (baseId) {
    const entry = await readRun(root, baseId);
    base = entry && 'run' in entry ? { ...entry.run, id: entry.id } : undefined;
  }
  if (!base || base.id === run.id || base.checklist !== run.checklist) return null;
  const measured = await Promise.all(
    runsToMeasure(base, run, earlier).map((r) => measuredRun(root, r))
  );
  return compareRuns(
    measured.find((m) => m.run.id === base.id) ?? (await measuredRun(root, base)),
    await measuredRun(root, run),
    measured
  );
}

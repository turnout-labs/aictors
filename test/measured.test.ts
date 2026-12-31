/** Reading measurements off disk: missing and damaged files, and which run is the base. */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { readRuns, type Run, RunSchema } from '../src/files.ts';
import { compareWith, measuredRun, readActivity, readAudits } from '../src/measured.ts';

const root = await mkdtemp(join(tmpdir(), 'aictors-measured-'));
after(() => rm(root, { recursive: true, force: true }));

const log = (steps: number): string =>
  Array.from({ length: steps }, () =>
    JSON.stringify({ tool: 'click', page: { url: 'http://localhost:3000/', title: 'Home' } })
  ).join('\n');

async function write(
  day: number,
  steps: number,
  rest: Partial<Run> = {},
  name?: string
): Promise<Run> {
  const date = `2026-01-${String(day).padStart(2, '0')}`;
  const folder = name ?? `${date}-checkout`;
  const run = RunSchema.parse({
    format: 'aictors.run/1',
    id: folder,
    runner: { kind: 'local', judged: false },
    status: 'completed',
    url: 'http://localhost:3000/',
    started_at: `${date}T00:00:00Z`,
    finished_at: null,
    checklist: 'checkout',
    actor: 'visitor',
    checklist_snapshot: { checks: [{ key: 'pay', description: 'Pay works' }] },
    results: [{ check: 'pay', status: 'passed', evidence: 'Paid' }],
    score: null,
    summary: null,
    cloud: null,
    ...rest,
  });
  const dir = join(root, 'runs', folder);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'run.json'), JSON.stringify(run));
  await writeFile(join(dir, 'activity.jsonl'), `${log(steps)}\n{"tool":"cli`);
  return run;
}

const stepsOf = <T extends { key: string }>(metrics: T[]): T =>
  metrics.find((m) => m.key === 'steps')!;

const runs: Run[] = [];
for (let day = 1; day <= 14; day++) runs.push(await write(day, day === 14 ? 50 : 10));
const last = runs[13]!;

test('readActivity and measuredRun: a line cut short by a crash is left out', async () => {
  assert.equal((await readActivity(root, runs[0]!.id)).length, 10);
  assert.deepEqual(await readActivity(root, 'missing'), []);
  const { metrics, audits } = await measuredRun(root, runs[0]!);
  assert.equal(stepsOf(metrics).value, 10);
  assert.equal(audits, null);
});

test('readAudits: null when the file is missing or not an audits file', async () => {
  const id = runs[1]!.id;
  const path = join(root, 'runs', id, 'audits.json');
  assert.equal(await readAudits(root, id), null);
  for (const text of ['{', '[]', '{"format":"aictors.audits/2","pages":[]}']) {
    await writeFile(path, text);
    assert.equal(await readAudits(root, id), null);
  }
  await writeFile(path, '{"format":"aictors.audits/1","pages":[]}');
  assert.deepEqual(await readAudits(root, id), []);
});

test('compareWith: the run before by default, or the one asked for', async () => {
  const compared = await compareWith(root, last);
  assert.equal(compared!.base.id, runs[12]!.id);
  const steps = stepsOf(compared!.metrics);
  assert.deepEqual([steps.verdict, steps.range], ['worse', { min: 9, max: 11, runs: 10 }]);

  // Older than the runs that set the range, but still one of the earlier runs.
  const first = await compareWith(root, last, runs[0]!.id);
  assert.equal(first!.base.id, runs[0]!.id);
  assert.equal(stepsOf(first!.metrics).verdict, 'worse');
});

test('compareWith: null when there is nothing to compare with', async () => {
  const other = await write(20, 5, { checklist: 'signup' });
  assert.equal(await compareWith(root, runs[0]!), null);
  for (const base of [last.id, 'missing', '../runs', other.id]) {
    assert.equal(await compareWith(root, last, base), null, base);
  }
});

test('an id is a folder name: nothing is read outside runs/', async () => {
  // Everything here would be found by a path joined from the id.
  const outside = join(root, 'outside');
  await mkdir(outside);
  await writeFile(join(outside, 'activity.jsonl'), log(99));
  await writeFile(join(outside, 'audits.json'), '{"format":"aictors.audits/1","pages":[]}');
  for (const id of ['../outside', '..', '.', '', `${last.id}/../../outside`, outside]) {
    assert.deepEqual(await readActivity(root, id), [], id);
    assert.equal(await readAudits(root, id), null, id);
  }

  // A run.json that says it lives elsewhere is read from the folder it is in.
  const planted = await write(21, 7, { id: '../outside', checklist: 'planted' });
  const folder = '2026-01-21-checkout';
  const run = await write(22, 8, { checklist: 'planted' });
  for (const base of [undefined, folder]) {
    const compared = await compareWith(root, run, base);
    assert.equal(compared!.base.id, folder);
    assert.equal(stepsOf(compared!.metrics).before, 7);
  }
  assert.equal(stepsOf((await measuredRun(root, planted)).metrics).value, null);
});

test('only regular files in a real run folder are read, up to a size', async () => {
  const run = await write(23, 6, { checklist: 'linked' });
  const dir = join(root, 'runs', run.id);
  const audits = join(dir, 'audits.json');
  const good = '{"format":"aictors.audits/1","pages":[]}';
  const target = join(root, 'elsewhere.json');
  await writeFile(target, good);
  // Endless or blocking to read, a file outside the project, and a folder.
  for (const to of ['/dev/zero', '/dev/stdin', target, root]) {
    await symlink(to, audits);
    assert.equal(await readAudits(root, run.id), null, to);
    await rm(audits);
  }
  await mkdir(audits);
  assert.equal(await readAudits(root, run.id), null);
  await rm(audits, { recursive: true });
  await writeFile(audits, good);
  assert.deepEqual(await readAudits(root, run.id), []);
  await truncate(audits, 20_000_001);
  assert.equal(await readAudits(root, run.id), null);

  await symlink(dir, join(root, 'runs', 'linked-folder'));
  assert.deepEqual(await readActivity(root, 'linked-folder'), []);
  assert.equal(await readAudits(root, 'linked-folder'), null);
  await rm(join(dir, 'activity.jsonl'));
  await symlink('/dev/zero', join(dir, 'activity.jsonl'));
  assert.deepEqual(await readActivity(root, run.id), []);
});

test('a run.json that is a pipe is an unreadable run, not a hang', async (t) => {
  if (process.platform === 'win32') return t.skip('No named pipes in a folder on Windows');
  const root = await mkdtemp(join(tmpdir(), 'aictors-pipe-'));
  try {
    await mkdir(join(root, 'runs', 'pipe'), { recursive: true });
    execFileSync('mkfifo', [join(root, 'runs', 'pipe', 'run.json')]);
    const [entry] = await readRuns(root);
    assert.ok(entry && 'error' in entry);
    assert.match(entry.error, /not a file/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a run.json that links to a device is an unreadable run, not a hang', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aictors-device-'));
  try {
    await mkdir(join(root, 'runs', 'device'), { recursive: true });
    await symlink('/dev/zero', join(root, 'runs', 'device', 'run.json'));
    const [entry] = await readRuns(root);
    assert.ok(entry && 'error' in entry);
    assert.match(entry.error, /not a file/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('compareWith: enough like runs are found among runs made other ways', async () => {
  const other = { runner: { kind: 'local', judged: false, client: { name: 'x', version: '1' } } };
  const checklist = 'rotated';
  for (let day = 1; day <= 24; day++) {
    // Every third run is made this way, so only 4 of the latest 10 are.
    const id = `2026-02-${String(day).padStart(2, '0')}-rotated`;
    await write(day, 10, { checklist, ...(day % 3 ? (other as Partial<Run>) : {}) }, id);
  }
  const run = await write(25, 30, { checklist }, '2026-02-25-rotated');
  const compared = await compareWith(root, run, '2026-02-24-rotated');
  const steps = stepsOf(compared!.metrics);
  assert.deepEqual([steps.verdict, steps.range], ['worse', { min: 9, max: 11, runs: 7 }]);
  assert.equal(compared!.checks[0]!.history.judged, 10);
});

test('measuredRun: an older run that was resumed says so in its log', async () => {
  const run = await write(26, 3, { checklist: 'resumed' });
  const path = join(root, 'runs', run.id, 'activity.jsonl');
  const start = (text: string) => JSON.stringify({ tool: 'start_run', text });
  await writeFile(path, `${start('Started')}\n${log(3)}`);
  assert.equal((await measuredRun(root, run)).run.resumed, undefined);
  await writeFile(path, `${start('Started')}\n${log(3)}\n${start('Resumed')}\n${log(3)}`);
  assert.equal((await measuredRun(root, run)).run.resumed, true);
  assert.equal(run.resumed, undefined, 'the run passed in is left as it was');

  const next = await write(27, 3, { checklist: 'resumed' });
  const { headline } = (await compareWith(root, next))!;
  assert.match(headline, /The run compared with was stopped and resumed\.$/);
});

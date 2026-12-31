/**
 * The run lifecycle on a fake browser: start, the refusals that keep verdicts
 * honest, finish, an interrupted run resumed by a new process, and Stop.
 */

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { nodeSupported } from '../src/doctor.ts';
import type { LaunchOptions, LocalDriver } from '../src/driver.ts';
import {
  appendJsonl,
  effectiveStatus,
  readJson,
  RunSchema,
  writeFileAtomic,
} from '../src/files.ts';
import { launchError } from '../src/launch-error.ts';
import { isTrustedHost, LocalSession, rebase, withoutQuery } from '../src/run.ts';

test('a browser that starts and exits is not reported as missing', () => {
  const missing = new Error('Executable does not exist');
  const exited = new Error('<launched> pid=123\nprivate profile path');
  assert.match(launchError(missing, missing), /install chromium/);
  for (const errors of [[exited, missing], [missing, exited], [new Error('spawn EPERM')]]) {
    assert.match(launchError(...errors), /permissions/);
    assert.doesNotMatch(launchError(...errors), /private|install/);
  }
});

/** A page that shows `visible` and nothing else. */
function fakeBrowser(visible: string[]) {
  const visited: string[] = [];
  let current = 'about:blank';
  const page = {
    id: 'page-1',
    goto: async (url: string) => {
      visited.push(url);
      current = url;
    },
    url: () => current,
    title: async () => 'Shop',
    screenshot: async () => Buffer.from('png'),
    evaluate: async (expr: unknown, arg?: { text: string | null }) =>
      typeof expr === 'function'
        ? arg?.text && visible.some((v) => v.toLowerCase().includes(arg.text!.toLowerCase()))
          ? 'text'
          : null
        : { ok: true, text: 'textbox "Search mugs" [ref_1]', truncated: false },
    waitForTimeout: async () => {},
    waitForLoadState: async () => {},
    close: async () => {},
  };
  let closed = false;
  const driver = {
    context: { activePage: async () => page, pages: async () => [page] },
    takeRefusal: () => null,
    takeWaits: () => [{ kind: 'navigation', ms: 120 }],
    thumbnail: async () => Buffer.from([0xff, 0xd8, 0xff]),
    close: async () => {
      closed = true;
    },
  } as unknown as LocalDriver;
  return { driver, visited, isClosed: () => closed };
}

const projects: string[] = [];
after(() => Promise.all(projects.map((p) => rm(p, { recursive: true, force: true }))));

async function project(
  checklist: Record<string, unknown> = {},
  actor: Record<string, unknown> = {}
): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'aictors-run-'));
  projects.push(dir);
  const sd = join(dir, '.aictors');
  await mkdir(join(sd, 'actors'), { recursive: true });
  await mkdir(join(sd, 'checklists'), { recursive: true });
  const json = (data: unknown) => JSON.stringify(data, null, 2);
  await writeFile(
    join(sd, 'aictors.json'),
    json({ format: 'aictors/1', local_base_url: 'http://localhost:4100', headless: true })
  );
  await writeFile(
    join(sd, 'actors', 'shopper.json'),
    json({
      name: 'First-time shopper',
      description: 'New to the site',
      persist_login: false,
      ...actor,
    })
  );
  await writeFile(
    join(sd, 'checklists', 'checkout.json'),
    json({
      name: 'Checkout',
      actor: 'shopper',
      url: 'https://staging.example.com/shop?ref=1',
      instructions: 'Buy the cheapest mug as a guest.',
      checks: [
        { key: 'search-box', description: 'The home page shows a search box' },
        {
          key: 'guest-checkout',
          description: 'Guest checkout needs no account',
          on_failure: 'stop',
        },
        {
          key: 'shipping-early',
          description: 'Shipping is shown early',
          type: 'weighted',
          weight: 2,
        },
        { key: 'order-total', description: 'Record the order total', type: 'informational' },
      ],
      pass_threshold: 80,
      ...checklist,
    })
  );
  return dir;
}

const runJson = async (dir: string, id: string) =>
  RunSchema.parse(
    JSON.parse(await readFile(join(dir, '.aictors', 'runs', id, 'run.json'), 'utf8'))
  );

const runId = (text: string) => text.match(/Run (\S+) (?:started|resumed)/)![1]!;

test('rebase swaps only the origin', () => {
  assert.equal(
    rebase('https://staging.example.com/shop?ref=1', 'http://localhost:4100'),
    'http://localhost:4100/shop?ref=1'
  );
  assert.equal(rebase('https://example.com/a', null), 'https://example.com/a');
  // The checklist's port must not survive a base without one.
  assert.equal(
    rebase('https://staging.example.com:8443/a', 'http://localhost'),
    'http://localhost/a'
  );
});

test('writes inside .aictors/ refuse to follow a symlink', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sd-links-'));
  after(() => rm(dir, { recursive: true, force: true }));
  const outside = join(dir, 'outside.txt');
  const run = join(dir, '.aictors', 'runs', 'r');
  await mkdir(run, { recursive: true });
  await symlink(outside, join(run, 'activity.jsonl'));
  await symlink(dir, join(run, 'shots'));
  await assert.rejects(appendJsonl(join(run, 'activity.jsonl'), { a: 1 }), /symlink/);
  await assert.rejects(writeFileAtomic(join(run, 'shots', 'k.png'), 'x'), /symlink/);
  assert.equal(await stat(outside).catch(() => null), null);
});

test('start_run names every field to fix in an invalid checklist', async () => {
  const dir = await project({
    instructions: '',
    checks: [{ key: 'Bad Key', description: 'x', type: 'vibes' }],
  });
  const session = new LocalSession({ project: dir, launch: async () => fakeBrowser([]).driver });
  await assert.rejects(session.startRun({ checklist: 'checkout' }), (err: Error) => {
    assert.match(err.message, /checklists\/checkout\.json: instructions:/);
    assert.match(err.message, /checks\.0\.key: Use lowercase letters/);
    assert.match(err.message, /checks\.0\.type:/);
    return true;
  });
  await session.close();
});

test('start_run refuses an actor the hosted inputs would refuse', async () => {
  const dir = await project(
    {},
    {
      system_prompt: 'x'.repeat(1001),
      knowledge: [{ title: 't'.repeat(121), content: 'c'.repeat(8001) }],
    }
  );
  const session = new LocalSession({ project: dir, launch: async () => fakeBrowser([]).driver });
  await assert.rejects(session.startRun({ checklist: 'checkout' }), (err: Error) => {
    assert.match(err.message, /actors\/shopper\.json: system_prompt:/);
    assert.match(err.message, /knowledge\.0\.title:/);
    assert.match(err.message, /knowledge\.0\.content:/);
    return true;
  });
  await session.close();
});

test('a cloud run written in the documented shape is listed, not unreadable', () => {
  const run = RunSchema.parse({
    format: 'aictors.run/1',
    id: '20261103-150000-checkout-cloud',
    runner: { kind: 'cloud', run_id: 'r1', judged: true, url: 'https://app.aictors.io/w/x' },
    status: 'completed',
    url: 'https://staging.example.com',
    started_at: '2026-11-03T04:00:00Z',
    finished_at: '2026-11-03T04:05:00Z',
    checklist: 'checkout',
    actor: 'shopper',
    checklist_snapshot: { checks: [{ key: 'search-box', description: 'A search box' }] },
    results: [{ check: 'search-box', status: 'passed', evidence: 'In the header.' }],
    score: { score: 100, outcome: 'passed', inconclusive: false },
    summary: 'Fine.',
    cloud: null,
  });
  assert.equal(run.score?.outcome, 'passed');
});

test('writes to one path at the same moment all land', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aictors-write-'));
  projects.push(dir);
  const path = join(dir, 'run.json');
  await Promise.all(Array.from({ length: 8 }, (_, i) => writeFileAtomic(path, String(i))));
  assert.match(await readFile(path, 'utf8'), /^[0-7]$/);
});

test('a run starts, refuses bad verdicts, is interrupted, resumes and finishes', async () => {
  const dir = await project();
  const first = fakeBrowser(['Search mugs']);
  const session = new LocalSession({ project: dir, launch: async () => first.driver });

  const started = await session.startRun({ checklist: 'checkout' });
  const id = runId(started);
  assert.match(started, /http:\/\/127\.0\.0\.1:\d+\/runs\/.+\?t=/);
  assert.match(started, /- \[shipping-early\] \(weighted x2, always\) Shipping is shown early/);
  assert.match(started, /- \[guest-checkout\] \(pass\/fail, always, the run stops if it fails\)/);
  assert.match(started, /Next: \[search-box\]/);
  // The checklist's origin is swapped for local_base_url.
  assert.deepEqual(first.visited, ['http://localhost:4100/shop?ref=1']);
  assert.equal((await runJson(dir, id)).status, 'running');

  await assert.rejects(
    session.evaluateCheck({ check: 'nope', status: 'passed', evidence: 'x' }),
    /No check "nope".*search-box, guest-checkout/
  );
  await assert.rejects(
    session.evaluateCheck({ check: 'search-box', status: 'informational', evidence: 'x' }),
    /is scored/
  );
  await assert.rejects(
    session.evaluateCheck({ check: 'order-total', status: 'passed', evidence: 'x' }),
    /is informational/
  );
  await assert.rejects(
    session.evaluateCheck({ check: 'search-box', status: 'passed', evidence: 'There is one.' }),
    /needs a locator/
  );
  await assert.rejects(
    session.evaluateCheck({
      check: 'search-box',
      status: 'passed',
      evidence: 'There is one.',
      locator: { text: 'Find a gift' },
    }),
    /"Find a gift" is not visible on the current page/
  );

  const passed = await session.evaluateCheck({
    check: 'search-box',
    status: 'passed',
    evidence: 'A field labelled Search mugs sits in the header.',
    locator: { text: 'Search mugs' },
  });
  assert.match(passed, /Recorded \[search-box\] as passed\.\nNext: \[guest-checkout\]/);
  await assert.rejects(
    session.evaluateCheck({ check: 'search-box', status: 'failed', evidence: 'x' }),
    /already has a verdict/
  );
  // A failure may cite an absence.
  await session.evaluateCheck({
    check: 'shipping-early',
    status: 'failed',
    evidence: 'Shipping first appears on the payment step.',
    fix: 'Show the shipping cost in the basket, before the payment step.',
  });
  await stat(join(dir, '.aictors', 'runs', id, 'shots', 'search-box.png'));

  // The process dies mid-run: run.json still says running, with a pid that is gone.
  await session.close();
  const path = join(dir, '.aictors', 'runs', id, 'run.json');
  await writeFile(
    path,
    JSON.stringify({ ...(await runJson(dir, id)), status: 'running', pid: 2 ** 31 - 1 })
  );
  assert.ok(first.isClosed());

  const second = fakeBrowser(['Continue as guest']);
  const restarted = new LocalSession({ project: dir, launch: async () => second.driver });
  await assert.rejects(
    restarted.startRun({ checklist: 'missing' }),
    /checklists\/missing\.json: file not found/
  );
  const resumed = await restarted.startRun({ checklist: 'checkout', resume: true });
  assert.equal(runId(resumed), id);
  assert.match(resumed, /- \[guest-checkout\]/);
  assert.match(resumed, /- \[order-total\]/);
  assert.doesNotMatch(resumed, /- \[search-box\]/);
  assert.doesNotMatch(resumed, /- \[shipping-early\]/);

  await restarted.evaluateCheck({
    check: 'guest-checkout',
    status: 'passed',
    evidence: 'A Continue as guest button skips the account step.',
    locator: { text: 'continue as guest' },
  });
  const last = await restarted.evaluateCheck({
    check: 'order-total',
    status: 'informational',
    evidence: '$27.45 including shipping',
  });
  assert.match(last, /Every check has a verdict: call finish_run/);

  const finished = await restarted.finishRun({
    summary: 'Guest checkout works; shipping shows late.',
  });
  assert.match(finished, /completed: failed\. Scored 0% against a 80% threshold/);
  assert.match(
    finished,
    /To fix:\n- \[shipping-early\] Suggested fix: Show the shipping cost in the basket, before the payment step\.\n {2}Evidence: Shipping first appears/
  );
  assert.ok(second.isClosed());

  const run = await runJson(dir, id);
  assert.equal(run.status, 'completed');
  assert.deepEqual(run.score, {
    score: 0,
    unit: null,
    outcome: 'failed',
    pass_threshold: 80,
    grade: null,
  });
  assert.deepEqual(
    run.results.map((r) => [r.check, r.status]),
    [
      ['search-box', 'passed'],
      ['shipping-early', 'failed'],
      ['guest-checkout', 'passed'],
      ['order-total', 'informational'],
    ]
  );
  assert.equal(run.runner.judged, false);
  assert.equal(run.runner.browser, 'local');
  // In a new browser, as the comparison with another run has to know.
  assert.equal(run.resumed, true);
  const activity = (await readFile(join(dir, '.aictors', 'runs', id, 'activity.jsonl'), 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line).tool);
  assert.deepEqual(
    [activity[0], activity[1], activity.at(-1)],
    ['start_run', 'navigate', 'finish_run']
  );
  assert.equal(await readFile(join(dir, '.aictors', '.gitignore'), 'utf8'), '.live/\n');
  await restarted.close();
});

test('run.json takes a fix on a result, and reads as before without one', () => {
  const parse = (result: Record<string, unknown>) =>
    RunSchema.parse({
      format: 'aictors.run/1',
      id: '20261103-150000-checkout',
      runner: { kind: 'local', judged: false },
      status: 'completed',
      url: 'https://staging.example.com',
      started_at: '2026-11-03T04:00:00Z',
      finished_at: '2026-11-03T04:05:00Z',
      checklist: 'checkout',
      actor: 'shopper',
      checklist_snapshot: { checks: [{ key: 'shipping-early', description: 'Shipping early' }] },
      results: [
        {
          check: 'shipping-early',
          status: 'failed',
          evidence: 'Late.',
          locator: { text: 'Shipping' },
          screenshot: 'shots/shipping-early.png',
          at: '2026-11-03T04:01:00Z',
          ...result,
        },
      ],
      score: { score: 0, outcome: 'failed' },
      summary: 'Late.',
      cloud: null,
    }).results[0]!;
  const rest = {
    check: 'shipping-early',
    status: 'failed',
    evidence: 'Late.',
    locator: { text: 'Shipping' },
    screenshot: 'shots/shipping-early.png',
    at: '2026-11-03T04:01:00Z',
  };
  assert.deepEqual(parse({ fix: 'x' }), { ...rest, fix: 'x' });
  assert.equal(parse({ fix: 'x'.repeat(300) }).fix?.length, 300);
  // A file from an older version: no key going in, none coming out.
  const old = parse({});
  assert.ok(!('fix' in old));
  assert.deepEqual(old, rest);
  // A fix that is not a short string is dropped, and the rest of the file stands.
  for (const bad of [null, 7, 'x'.repeat(301)]) {
    const read = parse({ fix: bad });
    assert.equal(read.fix, undefined, `fix: ${String(bad).slice(0, 8)}`);
    assert.deepEqual(JSON.parse(JSON.stringify(read)), rest);
  }
});

test('a failed verdict needs a fix', async () => {
  const dir = await project();
  const session = new LocalSession({ project: dir, launch: async () => fakeBrowser([]).driver });
  const id = runId(await session.startRun({ checklist: 'checkout' }));
  const verdict = {
    check: 'shipping-early',
    status: 'failed' as const,
    evidence: 'Shipping first appears on the payment step.',
  };
  const nothingKept = async () => {
    assert.deepEqual((await runJson(dir, id)).results, []);
    await assert.rejects(stat(join(dir, '.aictors', 'runs', id, 'shots', 'shipping-early.png')), {
      code: 'ENOENT',
    });
  };

  await assert.rejects(
    session.evaluateCheck(verdict),
    /^Error: Not recorded: a failed verdict needs a fix\. Send the same verdict again with "fix"/
  );
  await nothingKept();
  await assert.rejects(
    session.evaluateCheck({ ...verdict, fix: '   ' }),
    /a failed verdict needs a fix\. Send the same verdict again with "fix"/
  );
  await nothingKept();
  await assert.rejects(
    session.evaluateCheck({ ...verdict, fix: 'x'.repeat(301) }),
    /Not recorded: the fix is 301 characters and the most is 300\./
  );
  await nothingKept();
  // The refusals that came first still answer first, fix or no fix.
  await assert.rejects(
    session.evaluateCheck({ check: 'order-total', status: 'failed', evidence: 'x' }),
    /is informational/
  );
  await assert.rejects(
    session.evaluateCheck({ check: 'nope', status: 'failed', evidence: 'x' }),
    /No check "nope"/
  );

  // The same verdict with a fix is recorded, and the fix is kept without the space around it.
  const recorded = await session.evaluateCheck({
    ...verdict,
    fix: '  Show the shipping cost in the basket, before the payment step.\n',
  });
  assert.match(recorded, /^Recorded \[shipping-early\] as failed\.\n/);
  const [result, ...others] = (await runJson(dir, id)).results;
  assert.deepEqual(others, []);
  assert.equal(result!.fix, 'Show the shipping cost in the basket, before the payment step.');
  assert.equal(result!.evidence, verdict.evidence);
  assert.equal(result!.screenshot, 'shots/shipping-early.png');
  await stat(join(dir, '.aictors', 'runs', id, 'shots', 'shipping-early.png'));
  // A fix of exactly the most it may be is taken.
  await session.evaluateCheck({
    check: 'search-box',
    status: 'failed',
    evidence: 'None.',
    fix: 'x'.repeat(300),
  });
  assert.equal((await runJson(dir, id)).results[1]!.fix?.length, 300);
  await session.close();
});

test('a fix on a verdict that is not a failure is left out', async () => {
  const dir = await project();
  const session = new LocalSession({
    project: dir,
    launch: async () => fakeBrowser(['Search mugs']).driver,
  });
  const id = runId(await session.startRun({ checklist: 'checkout' }));
  const passed = await session.evaluateCheck({
    check: 'search-box',
    status: 'passed',
    evidence: 'In the header.',
    fix: 'x',
    locator: { text: 'Search mugs' },
  });
  assert.match(passed, /^Recorded \[search-box\] as passed\.\n/);
  await session.evaluateCheck({
    check: 'order-total',
    status: 'informational',
    evidence: '$27.45 including shipping',
    fix: 'x',
  });
  await session.evaluateCheck({
    check: 'shipping-early',
    status: 'failed',
    evidence: 'Late.',
    fix: ' Show shipping earlier. ',
  });
  await session.evaluateCheck({
    check: 'guest-checkout',
    status: 'blocked',
    evidence: 'A sign-in wall.',
    fix: 'x',
  });

  const run = await runJson(dir, id);
  assert.deepEqual(
    run.results.map((r) => [r.check, r.status, r.fix]),
    [
      ['search-box', 'passed', undefined],
      ['order-total', 'informational', undefined],
      ['shipping-early', 'failed', 'Show shipping earlier.'],
      ['guest-checkout', 'error', undefined],
    ]
  );
  const raw = await readFile(join(dir, '.aictors', 'runs', id, 'run.json'), 'utf8');
  assert.equal(raw.match(/"fix"/g)?.length, 1, 'one fix in the file, the failed one');
  // The activity log agrees with run.json.
  const logged = (await readFile(join(dir, '.aictors', 'runs', id, 'activity.jsonl'), 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as { tool: string; input: Record<string, unknown> })
    .filter((line) => line.tool === 'evaluate_check')
    .map((line) => [line.input.check, 'fix' in line.input ? line.input.fix : null]);
  assert.deepEqual(logged, [
    ['search-box', null],
    ['order-total', null],
    ['shipping-early', 'Show shipping earlier.'],
    ['guest-checkout', null],
  ]);
  await session.close();
});

test('finish_run leads a failed check with its fix, and falls back to the evidence', async () => {
  const dir = await project();
  const session = new LocalSession({ project: dir, launch: async () => fakeBrowser([]).driver });
  const id = runId(await session.startRun({ checklist: 'checkout' }));
  await session.evaluateCheck({
    check: 'shipping-early',
    status: 'failed',
    evidence: 'Shipping first appears on the payment step.',
    fix: 'Show shipping earlier.',
  });
  await session.close();
  // As an older version left it: a failed result with no fix, in a run cut short.
  const path = join(dir, '.aictors', 'runs', id, 'run.json');
  const written = await runJson(dir, id);
  await writeFile(
    path,
    JSON.stringify({
      ...written,
      status: 'running',
      pid: 2 ** 31 - 1,
      results: written.results.map(({ fix: _fix, ...result }) => result),
    })
  );
  assert.doesNotMatch(await readFile(path, 'utf8'), /"fix"/);

  const restarted = new LocalSession({
    project: dir,
    launch: async () => fakeBrowser([]).driver,
  });
  const resumed = await restarted.startRun({ checklist: 'checkout', resume: true });
  assert.equal(runId(resumed), id);
  assert.doesNotMatch(resumed, /- \[shipping-early\]/);
  const finished = await restarted.finishRun({ summary: 'Shipping shows late.' });
  assert.match(
    finished,
    /\n\nTo fix:\n- \[shipping-early\] Evidence: Shipping first appears on the payment step\.\n\nNot judged:\n- \[search-box\] Not judged before the run finished\./
  );
  assert.doesNotMatch(finished, /Suggested fix:/);
  assert.match(finished, /\n\nReport: http/);
  assert.equal((await runJson(dir, id)).results[0]!.fix, undefined);
  await restarted.close();
});

test('a failed stop check skips the rest, and Stop ends the run at the next call', async () => {
  const dir = await project();
  const session = new LocalSession({ project: dir, launch: async () => fakeBrowser([]).driver });
  const id = runId(await session.startRun({ checklist: 'checkout' }));
  const halted = await session.evaluateCheck({
    check: 'guest-checkout',
    status: 'failed',
    evidence: 'Checkout asks for an account first.',
    fix: 'Let a guest check out without an account.',
  });
  assert.match(
    halted,
    /\[search-box\] Skipped: the run stopped when "Guest checkout needs no account" failed\./
  );
  assert.match(halted, /Every check has a verdict/);
  await session.finishRun({ summary: 'Blocked by an account wall.' });
  assert.equal((await runJson(dir, id)).score?.outcome, 'failed');

  const next = runId(await session.startRun({ checklist: 'checkout' }));
  await writeFile(join(dir, '.aictors', '.live', 'stop'), next);
  const refused = await session.browserTool('read_page', {});
  assert.equal(refused.isError, true);
  assert.match(refused.text, /stopped from the viewer.*call finish_run/);
  assert.equal((await runJson(dir, next)).status, 'stopped');
  const finished = await session.finishRun({ summary: 'Stopped before judging anything.' });
  assert.match(finished, /stopped: inconclusive/);
  await assert.rejects(stat(join(dir, '.aictors', '.live', 'stop')));

  // A run still open in this process (the actor was interrupted) is resumed in place.
  const open = runId(await session.startRun({ checklist: 'checkout' }));
  await session.evaluateCheck({
    check: 'shipping-early',
    status: 'failed',
    evidence: 'Late.',
    fix: 'Show shipping earlier.',
  });
  await assert.rejects(
    session.startRun({ checklist: 'checkout' }),
    new RegExp(`Run ${open} of checkout is still going: .*resume`)
  );
  const carried = await session.startRun({ checklist: 'checkout', resume: true });
  assert.equal(runId(carried), open);
  assert.match(carried, /still open where the run left off/);
  assert.doesNotMatch(carried, /- \[shipping-early\]/);
  await session.finishRun({ summary: 'Carried on.' });
  assert.equal((await runJson(dir, open)).resumed, undefined, 'the same browser, all along');

  // A stopped run resumes with every check nobody judged.
  const resumed = await session.startRun({ checklist: 'checkout', resume: true });
  assert.equal(runId(resumed), next);
  assert.match(resumed, /Next: \[search-box\].*\(4 left\)/);
  assert.equal((await runJson(dir, next)).results.length, 0);
  await session.close();
  assert.equal((await runJson(dir, next)).status, 'interrupted');
});

const PASS_FAIL = {
  checks: [
    { key: 'search-box', description: 'The home page shows a search box' },
    { key: 'guest-checkout', description: 'Guest checkout needs no account' },
  ],
  pass_threshold: 50,
};

test('a run blocked part way is inconclusive in the reply and run.json', async () => {
  const dir = await project(PASS_FAIL);
  const session = new LocalSession({
    project: dir,
    launch: async () => fakeBrowser(['Search mugs']).driver,
  });
  const pass = {
    check: 'search-box',
    status: 'passed' as const,
    evidence: 'In the header.',
    locator: { text: 'Search mugs' },
  };
  const blocked = runId(await session.startRun({ checklist: 'checkout' }));
  await session.evaluateCheck(pass);
  await session.evaluateCheck({
    check: 'guest-checkout',
    status: 'blocked',
    evidence: 'A bot check replaced the page.',
  });
  const finished = await session.finishRun({ summary: 'Stopped by a bot check.' });
  assert.match(finished, /completed: inconclusive\. 1\/2 checks passed, 1 not judged\. /);
  assert.match(finished, /Not judged:\n- \[guest-checkout\] A bot check replaced the page\./);
  const saved = await runJson(dir, blocked);
  assert.equal(saved.score?.outcome, 'inconclusive');
  assert.equal(saved.results[1]!.status, 'error');

  // A check the actor never came to counts the same.
  const unreached = runId(await session.startRun({ checklist: 'checkout' }));
  await session.evaluateCheck(pass);
  await session.finishRun({ summary: 'Gave up.' });
  assert.equal((await runJson(dir, unreached)).score?.outcome, 'inconclusive');
  await session.close();
});

test('a check skipped by its run condition leaves the run passed', async () => {
  const dir = await project({
    checks: [PASS_FAIL.checks[0], { ...PASS_FAIL.checks[1], run_condition: 'if_previous_failed' }],
  });
  const session = new LocalSession({
    project: dir,
    launch: async () => fakeBrowser(['Search mugs']).driver,
  });
  const id = runId(await session.startRun({ checklist: 'checkout' }));
  await session.evaluateCheck({
    check: 'search-box',
    status: 'passed',
    evidence: 'In the header.',
    locator: { text: 'Search mugs' },
  });
  await session.finishRun({ summary: 'Fine.' });
  const saved = await runJson(dir, id);
  assert.equal(saved.results[1]!.status, 'skipped');
  assert.equal(saved.score?.outcome, 'passed');
  await session.close();
});

test('a checklist without weights says it has no score, at start and finish', async () => {
  const dir = await project(PASS_FAIL, { description: 'New to the site.' });
  const session = new LocalSession({
    project: dir,
    launch: async () => fakeBrowser(['Search mugs']).driver,
  });
  const started = await session.startRun({ checklist: 'checkout' });
  assert.match(started, /pass_threshold \(50\) applies to weighted checks only/);
  // The description's own full stop is not doubled.
  assert.match(started, /You are First-time shopper: New to the site\.\n/);
  await session.evaluateCheck({
    check: 'search-box',
    status: 'passed',
    evidence: 'In the header.',
    locator: { text: 'Search mugs' },
  });
  await session.evaluateCheck({
    check: 'guest-checkout',
    status: 'failed',
    evidence: 'No.',
    fix: 'Add guest checkout.',
  });
  const finished = await session.finishRun({ summary: 'Half.' });
  assert.match(
    finished,
    /completed: failed\. 1\/2 checks passed\. No score: this checklist has no weighted checks, so it passes only when every pass\/fail check passes\. Its pass_threshold \(50\) applies/
  );
  // A second finish_run, which subagents send, is answered rather than refused.
  assert.match(
    await session.finishRun({ summary: 'Again.' }),
    /has already finished: its report is at http/
  );
  assert.match(
    await session.evaluateCheck({ check: 'search-box', status: 'failed', evidence: 'x' }),
    /has already finished/
  );
  await session.close();
});

test('each browser step records its page, its waits and, if it moves the page, a picture', async () => {
  const dir = await project();
  const first = new LocalSession({ project: dir, launch: async () => fakeBrowser([]).driver });
  await first.startRun({ checklist: 'checkout' });
  await first.browserTool('read_page', {});
  await first.close();
  const [id] = await readdir(join(dir, '.aictors', 'runs'));
  const runDir = join(dir, '.aictors', 'runs', id!);
  assert.equal((await runJson(dir, id!)).revision, 2);

  // A resumed run numbers its pictures on from the highest, never over one.
  await writeFile(join(runDir, 'steps', '0003.jpg'), 'kept');
  const second = new LocalSession({ project: dir, launch: async () => fakeBrowser([]).driver });
  await second.startRun({ checklist: 'checkout', resume: true });
  await second.close();

  const lines = (await readFile(join(runDir, 'activity.jsonl'), 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  const steps = lines.filter((l) => l.tool !== 'start_run');
  assert.deepEqual(
    steps.map((l) => [l.tool, l.page, l.waits, l.shot]),
    [
      [
        'navigate',
        { url: 'http://localhost:4100/shop', title: 'Shop' },
        [{ kind: 'navigation', ms: 120 }],
        'steps/0001.jpg',
      ],
      [
        'read_page',
        { url: 'http://localhost:4100/shop', title: 'Shop' },
        [{ kind: 'navigation', ms: 120 }],
        undefined,
      ],
      [
        'navigate',
        { url: 'http://localhost:4100/shop', title: 'Shop' },
        [{ kind: 'navigation', ms: 120 }],
        'steps/0004.jpg',
      ],
    ]
  );
  assert.ok(steps.every((l) => typeof l.ms === 'number'));
  // start_run is not a browser step.
  assert.equal(lines[0].ms, undefined);
  assert.deepEqual([...(await readFile(join(runDir, 'steps', '0004.jpg')))], [0xff, 0xd8, 0xff]);
  assert.equal(await readFile(join(runDir, 'steps', '0003.jpg'), 'utf8'), 'kept');
});

test('a step keeps the page address without its query or fragment', () => {
  assert.equal(
    withoutQuery('https://app.test/callback?code=secret#token=x'),
    'https://app.test/callback'
  );
  assert.equal(withoutQuery('about:blank'), 'about:blank');
  assert.equal(withoutQuery('not a url'), 'not a url');
});

test('start_run keeps the start page out of its reply', async () => {
  const dir = await project();
  const session = new LocalSession({ project: dir, launch: async () => fakeBrowser([]).driver });
  const started = await session.startRun({ checklist: 'checkout' });
  assert.match(
    started,
    /The browser is open at http:\/\/localhost:4100\/shop\?ref=1: read the page/
  );
  assert.doesNotMatch(started, /Now on|Navigated to/);
  await session.close();
});

test('a missing file says what exists, or how to make one', async () => {
  const dir = await project();
  const session = new LocalSession({ project: dir, launch: async () => fakeBrowser([]).driver });
  await assert.rejects(
    session.startRun({ checklist: 'nope' }),
    /checklists\/nope\.json: file not found\. The checklists here are: checkout\./
  );
  await rm(join(dir, '.aictors', 'aictors.json'));
  await assert.rejects(
    session.startRun({ checklist: 'checkout' }),
    /aictors\.json: file not found\. Run \/aictors:setup/
  );
  // A file that is there but unreadable is not "not found".
  // A directory, not a chmod, so that this also holds when the tests run as root.
  const file = join(dir, 'unreadable.json');
  await mkdir(file);
  await assert.rejects(readJson(file, RunSchema), /could not read \(EISDIR\)/);
  await session.close();
});

test('a page with no host gets the third-party guard', () => {
  const trusted = ['localhost', 'staging.example.com'];
  for (const url of ['about:blank', 'data:,', 'blob:https://evil.example/123']) {
    assert.equal(isTrustedHost(URL.parse(url)?.hostname ?? '', trusted), false, url);
  }
  assert.equal(isTrustedHost('evil.example', trusted), false);
  assert.equal(isTrustedHost('localhost', trusted), true);
});

test('a kept login is kept per project, not shared by actor name', async () => {
  const home = await mkdtemp(join(tmpdir(), 'sd-home-'));
  projects.push(home);
  const before = process.env.HOME;
  process.env.HOME = home;
  try {
    const dirs: string[] = [];
    for (let i = 0; i < 2; i++) {
      const dir = await project({}, { persist_login: true });
      const session = new LocalSession({
        project: dir,
        launch: async (options: LaunchOptions) => {
          dirs.push(options.profileDir);
          return fakeBrowser([]).driver;
        },
      });
      await session.startRun({ checklist: 'checkout' });
      await session.close();
    }
    assert.equal(dirs.length, 2);
    assert.notEqual(dirs[0], dirs[1]);
    for (const d of dirs) assert.match(d, /\.aictors\/profiles\/[0-9a-f]{12}\/shopper$/);
  } finally {
    process.env.HOME = before;
  }
});

test('a running run.json whose pid was reused is still interrupted', async () => {
  const dir = await project();
  const session = new LocalSession({ project: dir, launch: async () => fakeBrowser([]).driver });
  const id = runId(await session.startRun({ checklist: 'checkout' }));
  const root = join(dir, '.aictors');
  assert.equal(effectiveStatus(root, await runJson(dir, id)), 'running');
  await session.close();
  // A clone, or a crash: no marker, and a pid that answers (this process).
  const path = join(root, 'runs', id, 'run.json');
  await writeFile(
    path,
    JSON.stringify({ ...(await runJson(dir, id)), status: 'running', pid: process.pid })
  );
  assert.equal(effectiveStatus(root, await runJson(dir, id)), 'interrupted');
  await writeFile(path, JSON.stringify({ ...(await runJson(dir, id)), pid: 1 }));
  const again = new LocalSession({ project: dir, launch: async () => fakeBrowser([]).driver });
  assert.equal(runId(await again.startRun({ checklist: 'checkout', resume: true })), id);
  await again.close();
});

test('open_ui lists the latest runs with their outcome and tally', async () => {
  const dir = await project(PASS_FAIL);
  const session = new LocalSession({ project: dir, launch: async () => fakeBrowser([]).driver });
  const id = runId(await session.startRun({ checklist: 'checkout' }));
  await session.evaluateCheck({
    check: 'guest-checkout',
    status: 'failed',
    evidence: 'No.',
    fix: 'Add guest checkout.',
  });
  await session.finishRun({ summary: 'Failed.' });
  const overview = await session.overview();
  assert.match(overview, /^http:\/\/127\.0\.0\.1:\d+\/\?t=/);
  assert.match(
    overview,
    new RegExp(`- checkout: completed, failed, 0/2 checks passed, started just now \\(${id}\\)`)
  );
  await session.close();
});

test('a cloud run pulled back before it started still reads', () => {
  const run = RunSchema.parse({
    format: 'aictors.run/1',
    id: 'r',
    runner: { kind: 'cloud', judged: true },
    status: 'running',
    url: 'https://example.com',
    started_at: null,
    finished_at: null,
    checklist: 'c',
    actor: 'a',
    checklist_snapshot: { checks: [] },
    results: [],
    score: null,
    summary: null,
    cloud: null,
  });
  assert.equal(run.started_at, null);
});

test('the CLI refuses a Node older than 22.18', () => {
  assert.equal(nodeSupported('22.17.1'), false);
  assert.equal(nodeSupported('20.19.0'), false);
  assert.equal(nodeSupported('22.18.0'), true);
  assert.equal(nodeSupported('24.1.0'), true);
});

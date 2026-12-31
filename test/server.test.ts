/**
 * The viewer's guards: only its own Host, only with the key, only files inside
 * `.aictors/`, and never a CORS header.
 */

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

import { startUi, type UiServer } from '../src/ui-server.ts';

let dir: string;
let ui: UiServer;
let cookie: string;

type Reply = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
};

function get(
  path: string,
  headers: Record<string, string> = {},
  method = 'GET',
  body?: string
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: ui.port,
        path,
        method,
        headers: { Host: `127.0.0.1:${ui.port}`, ...headers },
      },
      (res) => {
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: text }));
      }
    );
    req.on('error', reject);
    req.end(body);
  });
}

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'aictors-ui-'));
  const root = join(dir, '.aictors');
  await mkdir(join(root, 'runs', 'r1', 'shots'), { recursive: true });
  await writeFile(join(root, 'runs', 'r1', 'shots', 'a.png'), 'png');
  await writeFile(join(dir, 'secret.json'), '{"secret":true}');
  await symlink(join(dir, 'secret.json'), join(root, 'runs', 'r1', 'escape.json'));
  ui = await startUi({ root, port: 4790 });
  const signIn = await get(`/?t=${ui.token}`);
  cookie = String(signIn.headers['set-cookie']).split(';')[0]!;
});

after(async () => {
  await ui.close();
  await rm(dir, { recursive: true, force: true });
});

test('the key in the link becomes an HttpOnly, SameSite=Strict cookie', async () => {
  const signIn = await get(`/runs/r1?t=${ui.token}`);
  assert.equal(signIn.status, 302);
  assert.equal(signIn.headers.location, '/runs/r1');
  assert.match(String(signIn.headers['set-cookie']), /HttpOnly; SameSite=Strict; Path=\//);
  const page = await get('/', { Cookie: cookie });
  assert.equal(page.status, 200);
  assert.match(page.body, /<title>Aictors Studio<\/title>/);
  assert.match(page.body, /<svg class="wordmark" viewBox="312 0 1956 256"/);
  assert.equal(page.headers['access-control-allow-origin'], undefined);
});

test('no key, a wrong key or a wrong cookie is refused', async () => {
  assert.equal((await get('/')).status, 403);
  assert.equal((await get('/api/runs')).status, 403);
  assert.equal((await get('/?t=not-the-key')).status, 403);
  assert.equal((await get('/api/runs', { Cookie: `aictors_${ui.port}=guess` })).status, 403);
  // The identity probe answers anyone on the right Host, and says nothing else: a short hash
  // of the project (so the MCP server can tell whose viewer it is), never the folder.
  const probe = await get('/__aictors');
  assert.equal(probe.status, 200);
  const body = JSON.parse(probe.body);
  assert.deepEqual(Object.keys(body).sort(), ['aictors', 'project']);
  assert.equal(body.aictors, true);
  assert.match(body.project, /^[0-9a-f]{12}$/);
});

test('a foreign Host header is refused, key or not', async () => {
  for (const host of ['evil.example', `evil.example:${ui.port}`, `127.0.0.1:${ui.port + 1}`]) {
    assert.equal((await get('/__aictors', { Host: host })).status, 403, host);
    assert.equal((await get(`/?t=${ui.token}`, { Host: host })).status, 403, host);
  }
  assert.equal((await get('/__aictors', { Host: `localhost:${ui.port}` })).status, 200);
});

test('files are served from inside .aictors/ only', async () => {
  const shot = await get('/files/runs/r1/shots/a.png', { Cookie: cookie });
  assert.equal(shot.status, 200);
  assert.equal(shot.headers['content-type'], 'image/png');
  for (const path of [
    '/files/..%2fsecret.json',
    '/files/runs/..%2f..%2fsecret.json',
    '/files/%2e%2e%2f%2e%2e%2fsecret.json',
    '/files/runs/r1/escape.json',
  ]) {
    const res = await get(path, { Cookie: cookie });
    assert.equal(res.status, 403, path);
    assert.doesNotMatch(res.body, /secret/, path);
  }
});

test('Stop refuses another origin and a run that is not going', async () => {
  const headers = { Cookie: cookie, 'Content-Type': 'application/json' };
  const foreign = await get(
    '/api/stop',
    { ...headers, Origin: 'https://evil.example' },
    'POST',
    '{"run":"r1"}'
  );
  assert.equal(foreign.status, 403);
  assert.equal((await get('/api/stop', headers, 'POST', '{"run":"r1"}')).status, 409);
});

test('the runs list sends a summary per run, and one run is read alone', async () => {
  const root = join(dir, '.aictors');
  await mkdir(join(root, 'actors'), { recursive: true });
  await writeFile(join(root, 'actors', 'shopper.json'), '{"name":"First-time shopper"}');
  await mkdir(join(root, 'runs', 'r2'), { recursive: true });
  await writeFile(
    join(root, 'runs', 'r2', 'run.json'),
    JSON.stringify({
      format: 'aictors.run/1',
      id: 'r2',
      runner: { kind: 'local', judged: false },
      status: 'completed',
      url: 'http://localhost:3000',
      started_at: '2026-11-03T04:00:00Z',
      finished_at: '2026-11-03T04:01:00Z',
      checklist: 'sign-up',
      actor: 'shopper',
      checklist_snapshot: {
        name: 'Sign-up',
        checks: [
          { key: 'a', description: 'A' },
          { key: 'b', description: 'B' },
          { key: 'c', description: 'C', type: 'informational' },
          { key: 'd', description: 'D' },
        ],
      },
      results: [
        { check: 'a', status: 'passed', evidence: 'x' },
        { check: 'b', status: 'failed', evidence: 'y' },
        { check: 'd', status: 'error', evidence: 'z' },
      ],
      score: { score: null, outcome: 'failed' },
      summary: 'Half.',
      cloud: null,
    })
  );
  const list = JSON.parse((await get('/api/runs', { Cookie: cookie })).body);
  const r2 = list.find((e: { id: string }) => e.id === 'r2');
  assert.deepEqual(r2.tally, { passed: 1, total: 3 });
  // One check failed. The one that was not judged is not counted as a failure.
  assert.equal(r2.failed, 1);
  assert.equal(r2.checklist_name, 'Sign-up');
  assert.equal(r2.actor_name, 'First-time shopper');
  assert.equal(r2.results, undefined);
  assert.equal(r2.checklist_snapshot, undefined);
  const one = JSON.parse((await get('/api/runs/r2', { Cookie: cookie })).body);
  assert.equal(one.run.results.length, 3);
  assert.equal(one.run.actor_name, 'First-time shopper');
  for (const id of ['..', '.live', 'r2%2f..', 'nope']) {
    assert.equal((await get(`/api/runs/${id}`, { Cookie: cookie })).status, 404, id);
  }
});

test('the favicon request is answered without the key, with nothing', async () => {
  const res = await get('/favicon.ico');
  assert.equal(res.status, 204);
  assert.equal(res.body, '');
});

test('the viewer shows no collapsed-row thumbnail and says why an unweighted run has no score', async () => {
  const page = (await get('/', { Cookie: cookie })).body;
  assert.doesNotMatch(page, /class: 'thumb'/);
  assert.match(
    page,
    /No score: with no weighted checks, it passes only when every pass\/fail check passes/
  );
  assert.match(page, /Copy re-run command/);
  assert.doesNotMatch(page, /'\?v=' \+ Date\.now\(\)/);
});

test('the run report is a signed-in download with its own locked-down policy', async () => {
  const root = join(dir, '.aictors');
  await mkdir(join(root, 'runs', 'r2', 'shots'), { recursive: true });
  await writeFile(join(root, 'runs', 'r2', 'shots', 'a.png'), 'png');
  await writeFile(
    join(root, 'runs', 'r2', 'run.json'),
    JSON.stringify({
      format: 'aictors.run/1',
      id: 'r2',
      runner: { kind: 'local', judged: false },
      status: 'completed',
      url: 'http://localhost:3000',
      started_at: null,
      finished_at: null,
      checklist: 'home',
      actor: 'visitor',
      checklist_snapshot: { checks: [{ key: 'a', description: 'A' }] },
      results: [{ check: 'a', status: 'passed', evidence: 'Seen', screenshot: 'shots/a.png' }],
      score: null,
      summary: 'Fine',
      cloud: null,
    })
  );
  assert.equal((await get('/api/runs/r2/report.html')).status, 403);
  const ok = await get('/api/runs/r2/report.html', { Cookie: cookie });
  assert.equal(ok.status, 200, ok.body);
  assert.match(
    String(ok.headers['content-disposition']),
    /attachment; filename="aictors-r2\.html"/
  );
  assert.match(String(ok.headers['content-security-policy']), /default-src 'none'/);
  assert.match(ok.body, /data:image\/png;base64,/);
  assert.equal((await get('/api/runs/nope/report.html', { Cookie: cookie })).status, 404);
});

/** One line of a log. */
const click = '{"tool":"click","page":{"url":"http://localhost:3000/","title":"Home"}}\n';

/** A run on disk, with a log and audits, under a folder named `id`. */
async function writeRun(
  id: string,
  day: number,
  over: { run?: Record<string, unknown>; activity?: string; audits?: string } = {}
): Promise<void> {
  const folder = join(dir, '.aictors', 'runs', id);
  await mkdir(folder, { recursive: true });
  await writeFile(
    join(folder, 'run.json'),
    JSON.stringify({
      format: 'aictors.run/1',
      id,
      runner: { kind: 'local', judged: false },
      status: 'completed',
      url: 'http://localhost:3000',
      started_at: `2026-12-0${day}T10:00:00Z`,
      finished_at: `2026-12-0${day}T10:01:00Z`,
      checklist: 'compare',
      actor: 'visitor',
      checklist_snapshot: { checks: [{ key: 'pay', description: 'Pay works' }] },
      results: [{ check: 'pay', status: 'passed', evidence: 'Seen' }],
      score: { score: null, outcome: 'passed' },
      summary: 'Fine',
      cloud: null,
      ...over.run,
    })
  );
  const page = { url: 'http://localhost:3000/', title: 'Home' };
  await writeFile(
    join(folder, 'activity.jsonl'),
    over.activity ??
      [
        { tool: 'navigate', input: { url: '/' }, page },
        { tool: 'click', page, ms: 5 },
      ]
        .map((line) => `${JSON.stringify(line)}\n`)
        .join('')
  );
  const audits = {
    format: 'aictors.audits/1',
    pages: [
      {
        url: page.url,
        at: `2026-12-0${day}T10:00:05Z`,
        load: { ttfb_ms: 100, lcp_ms: 900, cls: 0 },
        fields: { total: 2, required: 1 },
        issues: [{ rule: 'label', impact: 'critical', help: 'Fields have labels', count: 1 }],
      },
    ],
  };
  await writeFile(join(folder, 'audits.json'), over.audits ?? JSON.stringify(audits));
}

const read = async (path: string) => {
  const res = await get(path, { Cookie: cookie });
  assert.equal(res.status, 200, `${path}: ${res.body}`);
  return JSON.parse(res.body);
};

test("a run's metrics are its own, and an unreadable audits.json only leaves the audits out", async () => {
  await writeRun('m1', 1);
  await writeRun('m2', 2, { activity: `${click}{"tool":"cli`, audits: '{"pages":' });
  assert.equal((await get('/api/runs/m1/metrics')).status, 403);
  const m1 = await read('/api/runs/m1/metrics');
  assert.deepEqual(Object.keys(m1), ['metrics', 'audits']);
  assert.equal(m1.metrics.find((m: { key: string }) => m.key === 'steps').value, 1);
  assert.equal(m1.audits[0].issues[0].rule, 'label');
  const m2 = await read('/api/runs/m2/metrics');
  assert.equal(m2.audits, null);
  assert.equal(m2.metrics.find((m: { key: string }) => m.key === 'steps').value, 1);
  // A log cut off mid-write still shows the lines before the cut.
  assert.deepEqual((await read('/api/runs/m2')).activity, [JSON.parse(click)]);
  for (const id of ['nope', '..', 'm1%2f..%2fm2']) {
    for (const what of ['metrics', 'compare']) {
      const res = await get(`/api/runs/${id}/${what}`, { Cookie: cookie });
      assert.equal(res.status, 404, `${id}/${what}`);
    }
  }
});

test('a run is compared with the one before it, or with the base that is asked for', async () => {
  await writeRun('c1', 1, {
    run: { checklist: 'cmp', score: { score: null, outcome: 'failed' } },
  });
  await writeRun('c2', 2, { run: { checklist: 'cmp' } });
  await writeRun('c3', 3, {
    run: {
      checklist: 'cmp',
      results: [{ check: 'pay', status: 'failed', evidence: 'No button' }],
      score: { score: null, outcome: 'failed' },
    },
  });
  await writeRun('other', 1, { run: { checklist: 'something-else' } });
  assert.equal((await get('/api/runs/c3/compare')).status, 403);

  const latest = await read('/api/runs/c3/compare');
  assert.equal(latest.comparison.base.id, 'c2');
  assert.equal(latest.comparison.checks[0].change, 'broke');
  assert.deepEqual(latest.bases, [
    { id: 'c2', started_at: '2026-12-02T10:00:00Z', outcome: 'passed' },
    { id: 'c1', started_at: '2026-12-01T10:00:00Z', outcome: 'failed' },
  ]);
  assert.equal((await read('/api/runs/c3/compare?base=c1')).comparison.base.id, 'c1');
  assert.deepEqual(await read('/api/runs/c1/compare'), { comparison: null, bases: [] });

  const report = await get('/api/runs/c3/report.html', { Cookie: cookie });
  assert.match(report.body, /<h2>Compared with the run before/);
  assert.match(report.body, /<h2>Measured/);
  assert.match(report.body, /Fields have labels/);
});

test('a base outside runs/, of another checklist or unknown is a plain 404', async () => {
  // A real run, one folder up from runs/, that a climbing base would find.
  const outside = join(dir, '.aictors', 'outside');
  await mkdir(outside, { recursive: true });
  const c2 = await readFile(join(dir, '.aictors', 'runs', 'c2', 'run.json'), 'utf8');
  await writeFile(join(outside, 'run.json'), c2);
  for (const base of [
    '../outside',
    '..%2foutside',
    '%2e%2e%2foutside',
    'c2/../../outside',
    encodeURIComponent(outside),
    '..',
    '.',
    '',
    'c2%00',
    'nope',
    'other',
    'c3',
  ]) {
    const res = await get(`/api/runs/c3/compare?base=${base}`, { Cookie: cookie });
    assert.equal(res.status, 404, base);
    assert.equal(res.body, 'No such run of this checklist to compare with', base);
  }
});

test('a run is measured from its own folder, whatever id its run.json claims', async () => {
  await writeRun('liar', 4, {
    run: { id: '../../outside', checklist: 'lies' },
    activity: click + click,
  });
  const { metrics } = await read('/api/runs/liar/metrics');
  assert.equal(metrics.find((m: { key: string }) => m.key === 'steps').value, 2);
});

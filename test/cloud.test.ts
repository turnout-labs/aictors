/**
 * `aictors login`, `logout` and `run --cloud` against a stand-in for Backsaw:
 * the sign-in, the tokens' life, what is refused before anything is sent, a run
 * followed through trouble, and what is written to `.aictors/runs/`.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { inspect } from 'node:util';

import { backsawOrigin, createAccount, signInLine } from '../src/account.ts';
import { Backsaw, BacksawError } from '../src/backsaw.ts';
import { buildRequest, runCloud } from '../src/cloud.ts';
import { readCredentials, updateCredentials, writeCredentials } from '../src/credentials-file.ts';
import { doctor } from '../src/doctor.ts';
import { readRun, readRuns } from '../src/files.ts';
import { startStudio } from '../src/studio.ts';
import { startUi } from '../src/ui-server.ts';
import { fakeBacksaw } from './helpers/fake-backsaw.ts';
import { makeProject } from './helpers/project.ts';

const CLI = join(import.meta.dirname, '../src/cli.ts');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const CONNECTION = { provider: 'anthropic', model: 'm', api_key: 'sk-very-private' };
const RUN = '/api/v1/checklist-runs/run_1';

const CHECKLIST = {
  name: 'Home page',
  actor: 'shopper',
  url: 'https://shop.example.com/start?x=1',
  instructions: 'Look around.',
  checks: [
    { key: 'heading', description: 'The heading says Mug Shop.' },
    { key: 'price', description: 'A price is shown.' },
  ],
};

let service: Awaited<ReturnType<typeof fakeBacksaw>>;
let home: string;
let project: string;
/** Every address this process asked for. */
const asked: string[] = [];
const realFetch = globalThis.fetch;
const dirs: string[] = [];

const files = (checklist: object = {}, actor: object = {}) => ({
  '.aictors/aictors.json': JSON.stringify({
    format: 'aictors/1',
    local_base_url: 'http://localhost:3000',
  }),
  '.aictors/actors/shopper.json': JSON.stringify({ name: 'Shopper', ...actor }),
  '.aictors/checklists/home.json': JSON.stringify({ ...CHECKLIST, ...checklist }),
});
const makeDir = async (contents: Record<string, string>) => {
  const dir = await makeProject(contents);
  dirs.push(dir);
  return dir;
};

const noting: typeof fetch = (input, init) => {
  asked.push(String(input));
  return realFetch(input, init);
};
const account = (options: Parameters<typeof createAccount>[0] = {}) =>
  createAccount({ origin: service.origin, fetch: noting, ...options });
const backsaw = () => new Backsaw(account(), { fetch: noting });
const signOut = () => createAccount().signOut();

/** The person's browser: opens the address, allows it and follows the way back. */
const allow = (url: string) => void realFetch(url).then((r) => r.text());
const signIn = () => account().login({ open: allow, say: () => {} });
type Stored = { access_token: string; refresh_token: string; expires_at: number };
const stored = async () => (await readCredentials()).backsaw as Stored;
const expire = () =>
  updateCredentials((c) => ({ ...c, backsaw: { ...(c.backsaw as Stored), expires_at: 0 } }));

/** What a hosted run leaves, by its own names for the checklist and the actor. */
const runJson = (more: object = {}) =>
  JSON.stringify({
    format: 'aictors.run/1',
    revision: 2,
    id: '20260101-000000-checklist',
    runner: { kind: 'local', package: 'aictors@0.0.0', judged: false },
    status: 'completed',
    pid: 7,
    url: 'https://shop.example.com/start?x=1',
    started_at: '2026-01-01T00:00:00.000Z',
    finished_at: '2026-01-01T00:01:00.000Z',
    checklist: 'checklist',
    actor: 'actor',
    checklist_snapshot: { ...CHECKLIST, instructions: 'Look around. And more.' },
    results: [
      {
        check: 'heading',
        status: 'passed',
        evidence: 'It says Mug Shop.',
        screenshot: 'shots/heading.png',
      },
      {
        check: 'price',
        status: 'failed',
        evidence: 'No \u001b[31mprice.',
        fix: 'Show the \u001b[31mprice on the product page.',
        screenshot: '../../../secret.png',
      },
    ],
    score: { score: null, outcome: 'failed' },
    summary: 'Fine.',
    cloud: null,
    ...more,
  });
const giveResults = () => {
  service.files.set('run.json', runJson());
  service.files.set(
    'activity.jsonl',
    [
      { at: '2026-01-01T00:00:01Z', tool: 'start_run', text: 'Started' },
      { at: '2026-01-01T00:00:02Z', tool: 'left_click', text: 'ok', shot: 'steps/0001.jpg' },
      { nonsense: true },
    ]
      .map((l) => JSON.stringify(l))
      .join('\n') + '\n{half'
  );
  service.files.set('shots/heading.png', PNG);
};

const start = async (options: Partial<Parameters<typeof runCloud>[0]> = {}) => {
  const said: string[] = [];
  const result = await runCloud({
    project,
    request: await buildRequest({ project, checklist: 'home' }),
    backsaw: backsaw(),
    say: (line) => said.push(line),
    pollMs: 5,
    patienceMs: 2_000,
    ...options,
  });
  return { ...result, said };
};

before(async () => {
  home = await mkdtemp(join(tmpdir(), 'aictors-home-'));
  dirs.push(home);
  process.env.AICTORS_HOME = home;
  service = await fakeBacksaw();
});
beforeEach(async () => {
  service.reset();
  asked.length = 0;
  project = await makeDir(files());
  await writeCredentials({ connection: CONNECTION });
});
after(async () => {
  service.close();
  await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
});

test('the address is https, or this computer', () => {
  assert.equal(backsawOrigin('https://backsaw.app/x?y'), 'https://backsaw.app');
  assert.equal(backsawOrigin('http://localhost:8787'), 'http://localhost:8787');
  for (const bad of ['http://backsaw.app', 'http://localhost.evil.test', 'ftp://x.test', 'nope']) {
    assert.throws(() => backsawOrigin(bad), /https:\/\//);
  }
});

test('signing in registers, proves itself with PKCE and keeps the tokens beside the model key', async () => {
  const said: string[] = [];
  await account().login({ open: allow, say: (l) => said.push(l) });
  assert.deepEqual(await readCredentials(), {
    connection: CONNECTION,
    backsaw: {
      origin: service.origin,
      client_id: 'client-1',
      access_token: service.issued.at(-2),
      refresh_token: service.issued.at(-1),
      expires_at: (await stored()).expires_at,
    },
  });
  assert.match(said.join('\n'), /\/oauth\/authorize\?response_type=code/, 'the address is printed');
  const authorize = new URL(
    service.seen.find((s) => s.path.startsWith('/oauth/authorize'))!.path,
    service.origin
  ).searchParams;
  assert.equal(authorize.get('scope'), 'tasks');
  assert.deepEqual(JSON.parse(service.seen.find((s) => s.path === '/oauth/register')!.body), {
    client_name: 'Aictors',
    redirect_uris: ['http://127.0.0.1/callback'],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  });
  assert.doesNotMatch(said.join('\n'), /bsm_/);
});

test('an answer with another state is refused, and does not end the wait', async () => {
  const statuses: number[] = [];
  await account().login({
    say: () => {},
    open: async (url) => {
      const redirect = new URL(new URL(url).searchParams.get('redirect_uri')!);
      const forged = await realFetch(`${redirect}?code=stolen&state=guess`);
      statuses.push(forged.status);
      statuses.push((await realFetch(`${redirect}?code=stolen`)).status);
      statuses.push((await realFetch(new URL('/other', redirect))).status);
      assert.ok(!service.paths().includes('POST /oauth/token'), 'its code is never used');
      allow(url);
    },
  });
  assert.deepEqual(statuses, [400, 400, 404]);
  assert.ok(await stored());
});

test('a sign-in that is cancelled, answered by another server or left alone saves nothing', async () => {
  const answer = (query: Record<string, string>) => (url: string) => {
    const q = new URL(url).searchParams;
    const back = new URL(q.get('redirect_uri')!);
    for (const [k, v] of Object.entries({ state: q.get('state')!, ...query }))
      back.searchParams.set(k, v);
    void realFetch(back).then((r) => r.text());
  };
  const say = () => {};
  await assert.rejects(
    account().login({ say, open: answer({ error: 'access_denied', iss: service.origin }) }),
    /cancelled/
  );
  await assert.rejects(
    account().login({ say, open: answer({ code: 'x', iss: 'https://other.test' }) }),
    /did not finish/
  );
  await assert.rejects(account().login({ say, open: answer({ code: 'x' }) }), /did not finish/);
  await assert.rejects(account({ signInMs: 20 }).login({ say, open: () => {} }), /in time/);
  assert.ok(!service.paths().includes('POST /oauth/token'));
  assert.equal(await stored(), undefined);
});

test('a discovery document that names another site is not used', async () => {
  for (const key of ['issuer', 'token_endpoint', 'revocation_endpoint', 'registration_endpoint']) {
    service.setDiscovery({ [key]: 'https://elsewhere.test/x' });
    await assert.rejects(signIn(), /another site/);
  }
  assert.ok(service.paths().every((p) => p.startsWith('GET /.well-known/')));
});

test('an expired token is refreshed once, and the rotated one saved before it is used', async () => {
  await signIn();
  const old = await stored();
  await expire();
  const client = backsaw();
  await Promise.all([1, 2, 3].map(() => client.api('checklist-runs/run_1?project=shop')));
  const now = await stored();
  assert.notEqual(now.refresh_token, old.refresh_token);
  assert.equal(service.paths().filter((p) => p === 'POST /oauth/token').length, 2);
  assert.ok(
    service.seen.filter((s) => s.auth).every((s) => s.auth === `Bearer ${now.access_token}`)
  );
  assert.deepEqual((await readCredentials()).connection, CONNECTION);
});

test('two processes refreshing at once both stay signed in', async () => {
  await signIn();
  await expire();
  await Promise.all([1, 2, 3].map(() => backsaw().api('checklist-runs/run_1?project=shop')));
  await backsaw().api('checklist-runs/run_1?project=shop');
  assert.ok(await stored());
});

test('a sign-in that has ended says what to run, and signing out during a refresh sticks', async () => {
  await signIn();
  await updateCredentials((c) => ({
    ...c,
    backsaw: { ...(c.backsaw as Stored), refresh_token: 'spent', expires_at: 0 },
  }));
  await assert.rejects(backsaw().api('checklist-runs/run_1'), /has ended. Run `aictors login`/);

  await signIn();
  await expire();
  const client = new Backsaw(
    account({
      fetch: async (input, init) => {
        const res = await realFetch(input, init);
        if (String(input).endsWith('/token'))
          await updateCredentials(({ backsaw: _, ...rest }) => rest);
        return res;
      },
    })
  );
  await assert.rejects(client.api('checklist-runs/run_1'), /aictors login/);
  assert.equal(await stored(), undefined);
});

test('a renewal that something else turns down is worth another try, and keeps the sign-in', async () => {
  await signIn();
  await expire();
  const client = backsaw();
  for (const status of [403, 503, 'drop'] as const) {
    service.faults.push({ on: 'POST /oauth/token', status });
    await assert.rejects(
      client.api('checklist-runs/run_1?project=shop'),
      (err) => err instanceof BacksawError && err.passing && /could not renew/.test(err.message)
    );
  }
  assert.ok((await client.api('checklist-runs/run_1?project=shop')).ok);
});

test('tokens go only to the server that issued them, and through no redirect', async () => {
  await signIn();
  await assert.rejects(
    new Backsaw(account({ origin: 'http://127.0.0.1:9' })).api('checklist-runs/run_1'),
    /not signed in/
  );
  let reached = 0;
  const elsewhere = createServer((_req, res) => {
    reached += 1;
    res.end('{}');
  });
  await new Promise<void>((ok) => elsewhere.listen(0, '127.0.0.1', ok));
  const to = `http://127.0.0.1:${(elsewhere.address() as AddressInfo).port}/`;
  service.faults.push({ on: `GET ${RUN}`, status: 307, to });
  await assert.rejects(backsaw().api('checklist-runs/run_1'), /answered 307/);
  elsewhere.close();
  assert.equal(reached, 0);
  assert.ok(asked.every((url) => new URL(url).origin === service.origin));
});

test('signing out revokes and forgets, and keeps the model connection', async () => {
  await signIn();
  const { refresh_token } = await stored();
  assert.equal(await signOut(), 'Signed out of Backsaw.');
  const revoke = new URLSearchParams(service.seen.find((s) => s.path === '/oauth/revoke')!.body);
  assert.equal(revoke.get('token'), refresh_token);
  assert.equal(revoke.get('client_id'), 'client-1');
  assert.deepEqual(await readCredentials(), { connection: CONNECTION });
  assert.match(await signOut(), /not signed in/);

  await signIn();
  service.faults.push({ on: 'POST /oauth/revoke', status: 503 });
  assert.match(await signOut(), /could not be told/);
  assert.equal(await stored(), undefined);
});

test('what cannot work is refused before anything is sent', async () => {
  const refuse = async (
    contents: Record<string, string>,
    message: RegExp,
    options: Partial<Parameters<typeof buildRequest>[0]> = {}
  ) =>
    assert.rejects(
      buildRequest({ project: await makeDir(contents), checklist: 'home', ...options }),
      message
    );
  for (const url of [
    'http://localhost:3000/',
    'https://192.168.1.4/',
    'https://intranet/',
    'https://printer.local/',
  ]) {
    await refuse(files({ url }), /public address. Give one with --url/);
  }
  await refuse(files(), /public address/, { url: 'http://127.0.0.1:3000' });
  await refuse(files({ url: 'http://shop.example.com/' }), /https:\/\/ addresses only/);
  await refuse(files({ url: 'https://me:pw@shop.example.com/' }), /user name or password/);
  await refuse(files({}, { persist_login: true }), /persist_login/);
  await refuse(files({ misspelt: 1 }), /checklists\/home\.json.*misspelt/s);
  await refuse(files(), /web address/, { url: 'preview' });
  await refuse(files(), /--max-steps/, { maxSteps: 0 });
  await refuse(files(), /--max-steps/, { maxSteps: NaN });
  await refuse(files(), /--project/, { backsawProject: 'a/b' });
  await refuse(files(), /not a checklist slug/, { checklist: '../home' });
  await refuse(files(), /file not found/, { checklist: 'other' });
  assert.deepEqual(service.paths(), []);
});

test('the request holds the checklist, its actor and the options, and no model connection', async () => {
  await signIn();
  giveResults();
  await start({
    request: await buildRequest({
      project: await makeDir(files({ cloud: { id: 'x' } }, { cloud: { id: 'y' } })),
      checklist: 'home',
      url: 'https://preview.example.com:8443/ignored',
      maxSteps: 12,
      backsawProject: 'shop',
    }),
  });
  const post = service.seen.find((s) => s.path.startsWith('/api/v1/checklist-runs?'))!;
  assert.equal(post.path, '/api/v1/checklist-runs?project=shop');
  assert.deepEqual(JSON.parse(post.body), {
    slug: 'home',
    checklist: {
      ...CHECKLIST,
      checks: CHECKLIST.checks.map((c) => ({
        ...c,
        type: 'pass_fail',
        run_condition: 'always',
        on_failure: 'continue',
      })),
      score_type: 'percent',
    },
    actor: { name: 'Shopper', knowledge: [] },
    url: 'https://preview.example.com:8443/start?x=1',
    max_steps: 12,
    project: 'shop',
  });
  assert.doesNotMatch(inspect(service.seen, { depth: 5 }), /sk-very-private/);
});

test('a run is followed through failures and an expired token, then saved like a local one', async () => {
  await signIn();
  giveResults();
  service.setStates([
    { state: 'starting' },
    { state: 'running' },
    { state: 'running' },
    { state: 'done', outcome: 'failed' },
  ]);
  const poll = `GET ${RUN}`;
  service.faults.push({ on: poll, status: 'drop' }, { on: poll, status: 503 });
  service.faults.push({ on: poll, status: 401 }, { on: poll, status: 429 });
  service.faults.push({ on: `${poll}/files/run.json`, status: 'drop' });

  const { passed, report, said } = await start();
  assert.equal(passed, false);
  assert.deepEqual(said, [
    `Run started in Backsaw: ${service.origin}/t/shop/checklists`,
    '  Starting a browser',
    '  The actor is at work',
  ]);
  assert.equal(service.paths().filter((p) => p === 'POST /api/v1/checklist-runs').length, 1);
  assert.ok(
    service.paths().every((p) => !p.includes('run_1') || p.endsWith('?project=shop')),
    'every later call names the project the start answered'
  );

  const [id] = await readdir(join(project, '.aictors/runs'));
  assert.match(id!, /^\d{8}-\d{6}-home$/);
  assert.match(report, new RegExp(`^Run ${id}: failed. 1/2 checks passed. It used 2 browser min`));
  assert.match(
    report,
    /To fix:\n- \[price\] Suggested fix: Show the {2}\[31mprice on the product page\.\n {2}Evidence: No {2}\[31mprice\./,
    'no control characters'
  );
  const root = join(project, '.aictors');
  const entry = await readRun(root, id!);
  assert.ok(entry && 'run' in entry, inspect(entry));
  const { run } = entry;
  assert.deepEqual(run.runner, {
    kind: 'cloud',
    package: 'aictors@0.0.0',
    judged: false,
    run_id: 'run_1',
    url: `${service.origin}/t/shop/checklists`,
  });
  assert.equal(run.id, id);
  assert.equal(run.checklist, 'home');
  assert.equal(run.actor, 'shopper');
  assert.equal(run.status, 'completed');
  assert.equal(run.pid, undefined);
  assert.equal(run.checklist_snapshot.instructions, 'Look around.');
  assert.deepEqual(
    run.results.map((r) => r.screenshot),
    ['shots/heading.png', undefined],
    'only a picture that was written is named'
  );
  // The fix is kept as Backsaw sent it: the files hold the text, the terminal a plain copy.
  assert.equal(run.results[1]!.fix, 'Show the \u001b[31mprice on the product page.');
  assert.equal(run.results[0]!.fix, undefined);
  const activity = await readFile(join(root, 'runs', id!, 'activity.jsonl'), 'utf8');
  assert.equal(activity.trim().split('\n').length, 2);
  assert.doesNotMatch(activity, /shot|half/);
  assert.deepEqual(await readFile(join(root, 'runs', id!, 'shots/heading.png')), PNG);

  // The viewer and its report take it as they take a local run.
  const ui = await startUi({ root });
  try {
    const first = await realFetch(ui.link(), { redirect: 'manual' });
    const headers = { cookie: first.headers.get('set-cookie')!.split(';')[0]! };
    const at = (path: string) => realFetch(`http://127.0.0.1:${ui.port}${path}`, { headers });
    const shown = (await (await at(`/api/runs/${id}`)).json()) as { activity: unknown[] };
    assert.equal(shown.activity.length, 2);
    const html = await (await at(`/api/runs/${id}/report.html`)).text();
    assert.match(html, /It says Mug Shop/);
  } finally {
    await ui.close();
  }
});

test('a hosted result with no fix shows its evidence', async () => {
  await signIn();
  giveResults();
  service.files.set(
    'run.json',
    runJson({
      results: [
        { check: 'heading', status: 'passed', evidence: 'It says Mug Shop.' },
        { check: 'price', status: 'failed', evidence: 'No price.' },
      ],
    })
  );
  service.setStates([{ state: 'done', outcome: 'failed' }]);
  const { passed, report } = await start();
  assert.equal(passed, false);
  assert.match(report, /To fix:\n- \[price\] Evidence: No price\./);
  assert.doesNotMatch(report, /Suggested fix/);
  const [entry] = await readRuns(join(project, '.aictors'));
  assert.ok(entry && 'run' in entry, inspect(entry));
  assert.deepEqual(
    entry.run.results.map((r) => [r.check, r.status, 'fix' in r]),
    [
      ['heading', 'passed', false],
      ['price', 'failed', false],
    ]
  );
  const raw = await readFile(join(project, '.aictors/runs', entry.run.id, 'run.json'), 'utf8');
  assert.doesNotMatch(raw, /"fix"/);
});

// A fix that is not a short string is dropped, and the run is still saved.
test('a hosted fix this version cannot read is left out, not the run', async () => {
  await signIn();
  giveResults();
  service.files.set(
    'run.json',
    runJson({
      results: [
        { check: 'heading', status: 'passed', evidence: 'It says Mug Shop.' },
        { check: 'price', status: 'failed', evidence: 'No price.', fix: 'x'.repeat(301) },
      ],
    })
  );
  service.setStates([{ state: 'done', outcome: 'failed' }]);
  const { report } = await start();
  assert.match(report, /To fix:\n- \[price\] Evidence: No price\./);
  const [entry] = await readRuns(join(project, '.aictors'));
  assert.ok(entry && 'run' in entry, inspect(entry));
  assert.equal(entry.run.results[1]!.fix, undefined);
});

test('only known files are written, in a new folder, whatever the service lists', async () => {
  await signIn();
  giveResults();
  const bad = [
    '../../../escape.json',
    '/etc/passwd',
    'shots/../../evil.png',
    'shots/unknown.png',
    'steps/0001.jpg',
    'shots/heading.png/../x',
    'run.json\n',
  ];
  for (const path of bad) service.files.set(path, 'bad');
  await start();
  await start();
  const { passed } = await start();
  assert.equal(passed, true);
  const runs = join(project, '.aictors/runs');
  const ids = await readdir(runs);
  assert.equal(ids.length, 3, 'three runs, none over another');
  for (const id of ids) {
    assert.deepEqual((await readdir(join(runs, id), { recursive: true })).sort(), [
      'activity.jsonl',
      'run.json',
      'shots',
      join('shots', 'heading.png'),
    ]);
  }
  assert.ok((await readRuns(join(project, '.aictors'))).every((e) => 'run' in e));
  assert.deepEqual((await readdir(join(project, '.aictors'))).sort(), [
    'actors',
    'aictors.json',
    'checklists',
    'runs',
  ]);
  assert.ok(!service.paths().some((p) => /unknown|steps|passwd|evil|escape/.test(p)));
});

test('a run with no results makes no folder, and unreadable ones are not saved', async () => {
  await signIn();
  service.setStates([{ state: 'failed', error: 'The browser did not start.' }]);
  const none = await start();
  assert.equal(none.passed, false);
  assert.match(none.report, /ended without results\. The browser did not start\./);
  service.setStates([{ state: 'done', outcome: 'passed' }]);
  service.files.set('run.json', '{"format":"other"}');
  await assert.rejects(start(), /not saved: The results are in a form/);
  await assert.rejects(readdir(join(project, '.aictors/runs')), { code: 'ENOENT' });
});

test('stopping tells the service and still collects what there is', async () => {
  await signIn();
  giveResults();
  service.files.set('run.json', runJson({ status: 'running', finished_at: null, score: null }));
  service.setStates([{ state: 'running' }]);
  service.faults.push({ on: `POST ${RUN}/stop`, status: 'drop' });
  const stop = new AbortController();
  const { passed, report } = await start({
    stop: stop.signal,
    say: (line) => {
      if (/at work/.test(line)) stop.abort();
    },
  });
  assert.equal(passed, false);
  assert.match(report, /: stopped\. 1\/2/);
  assert.equal(service.paths().filter((p) => p.includes('/stop')).length, 2, 'asked again');
  const [entry] = await readRuns(join(project, '.aictors'));
  assert.ok(entry && 'run' in entry);
  assert.equal(entry.run.status, 'stopped');
  assert.ok(entry.run.finished_at);
});

test("the service's own words are passed on, and a lost start is not tried again", async () => {
  await signIn();
  const on = 'POST /api/v1/checklist-runs';
  service.faults.push({ on, status: 409, body: { error: 'No minutes left.\u001b[2J' } });
  await assert.rejects(start(), { message: 'No minutes left. [2J' });
  service.faults.push({ on, status: 'drop' });
  await assert.rejects(start(), /Could not reach Backsaw.*If the run did start/);
  assert.equal(service.paths().filter((p) => p === on).length, 2);
  service.setStates([{ state: 'running' }]);
  for (let i = 0; i < 50; i++) service.faults.push({ on: `GET ${RUN}`, status: 'drop' });
  await assert.rejects(start({ patienceMs: 20 }), /may still be going\. See it at http/);
});

test('with no sign-in a run signs in first where someone can, and says so where not', async () => {
  await assert.rejects(start(), /Run `aictors login` first/);
  assert.deepEqual(service.paths(), []);
  giveResults();
  assert.equal((await start({ signIn })).passed, true);
});

test('doctor says whether there is a sign-in, without asking the service', async () => {
  assert.match(await signInLine(), /^-- {3}Not signed in to Backsaw/);
  await signIn();
  service.reset();
  const line = await signInLine();
  assert.equal(
    line,
    `ok   Signed in to Backsaw (${new URL(service.origin).host}), for \`aictors run --cloud\``
  );
  assert.ok((await doctor({ project, account: line })).lines.includes(line));
  assert.deepEqual(service.paths(), []);
});

/** The real command, its output collected. */
function cli(args: string[], onOutput: (text: string, kill: () => void) => void = () => {}) {
  const child = spawn(process.execPath, [CLI, ...args], {
    env: {
      ...process.env,
      AICTORS_HOME: home,
      AICTORS_PROJECT_DIR: project,
      AICTORS_BACKSAW_URL: service.origin,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', (text: string) => {
      output += text;
      onOutput(output, () => child.kill('SIGINT'));
    });
  }
  return new Promise<{ code: number | null; output: string }>((ok) =>
    child.on('close', (code) => ok({ code, output }))
  );
}

test('the command line: sign in, run, stop, sign out, and no token anywhere it should not be', async () => {
  const said: string[] = [];
  const say = async (result: ReturnType<typeof cli>) => {
    const { code, output } = await result;
    said.push(output);
    return { code, output };
  };

  const early = await say(cli(['run', 'home', '--cloud']));
  assert.equal(early.code, 1);
  assert.match(early.output, /aictors login/);
  for (const [args, message] of [
    [['run', 'home', '--cloud', '--resume'], /cannot be resumed/],
    [['run', 'home', '--url', 'https://x.test'], /add --cloud/],
    [['run', 'home', '--cloud', '--max-steps', 'lots'], /whole number/],
  ] as const) {
    const refused = await say(cli([...args]));
    assert.equal(refused.code, 1);
    assert.match(refused.output, message);
  }

  let opened = false;
  const login = await say(
    cli(['login', '--no-open'], (text) => {
      const url = /^ {2}(http\S+)\n/m.exec(text)?.[1];
      if (url && !opened) allow(url);
      opened ||= Boolean(url);
    })
  );
  assert.equal(login.code, 0, login.output);

  giveResults();
  const done = await say(cli(['run', 'home', '--cloud']));
  assert.equal(done.code, 0, done.output);
  assert.match(done.output, /Run \S+-home: passed/);

  // Ctrl+C, arriving twice at once as it does under npx, stops the run once.
  // The first stop goes unanswered, so the run outlasts the second signal.
  service.setStates([{ state: 'running' }]);
  service.faults.push({ on: `POST ${RUN}/stop`, status: 503 });
  let pressed = false;
  const stopped = await say(
    cli(['run', 'home', '--cloud'], (text, kill) => {
      if (pressed || !/at work/.test(text)) return;
      pressed = true;
      kill();
      setTimeout(kill, 50);
    })
  );
  assert.equal(stopped.code, 1, stopped.output);
  assert.match(stopped.output, /Stopping the run[\s\S]*: stopped\./);

  assert.equal((await say(cli(['logout']))).code, 0);
  assert.equal(await stored(), undefined);

  assert.ok(service.issued.length > 0);
  const written = await Promise.all(
    (await readdir(project, { recursive: true, withFileTypes: true }))
      .filter((f) => f.isFile())
      .map((f) => readFile(join(f.parentPath, f.name), 'utf8'))
  );
  for (const token of service.issued) {
    for (const text of [...said, ...written]) assert.ok(!text.includes(token));
  }
});

test('one sign-in: made in Studio, used by run --cloud, and ended for both by logout', async () => {
  process.env.AICTORS_BACKSAW_URL = service.origin;
  const studio = await startStudio({ project, port: 4890 });
  try {
    const base = `http://127.0.0.1:${studio.ui.port}`;
    const first = await realFetch(studio.link(), { redirect: 'manual' });
    const cookie = first.headers.get('set-cookie')!.split(';')[0]!;
    const page = async (path: string, body?: object) => {
      const res = await realFetch(`${base}/api/studio/account${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { cookie, origin: base, 'content-type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      return (await res.json()) as { signed_in: boolean; projects: string[] };
    };
    const attempt = '7f0c9f0e-3c1b-4d0a-9d55-0d6f7c1a2b3c';
    await page('/sign-in', { attempt });
    // The tab Studio opens is sent on to Backsaw, and back to this computer.
    await realFetch(`${base}/api/studio/account/open?attempt=${attempt}`, { headers: { cookie } });
    assert.deepEqual((await page('')).projects, ['Mug Shop']);

    giveResults();
    const run = await cli(['run', 'home', '--cloud']);
    assert.equal(run.code, 0, run.output);
    const who = await cli(['whoami']);
    assert.match(who.output, /signed in to Backsaw[^]+Mug Shop/);
    assert.match((await cli(['doctor'])).output, /ok {3}Signed in to Backsaw/);
    assert.match((await cli(['login', '--no-open'])).output, /already signed in to Backsaw/);

    assert.equal((await cli(['logout'])).output, 'Signed out of Backsaw.\n');
    assert.equal((await page('')).signed_in, false);
  } finally {
    await studio.close();
    delete process.env.AICTORS_BACKSAW_URL;
  }
});

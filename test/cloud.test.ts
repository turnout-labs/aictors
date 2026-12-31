/**
 * The cloud service end to end, but for Cloudflare's container: the Worker,
 * its Durable Object, D1 and R2 run in workerd (Miniflare), the container's
 * runner runs in this process on a fake browser and model, and the CLI's
 * client starts a run and brings its files home.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

import { build } from 'esbuild';
import { convertV4MiniflareOptions, Response as MfResponse, Miniflare } from 'miniflare';

import { createRunner } from '../cloud/container/server.ts';
import { RunRequestSchema } from '../src/cloud-protocol.ts';
import { buildRequest, CloudClient, cloudService, saveCloudRun } from '../src/cloud.ts';
import type { Connection } from '../src/credentials.ts';
import { readJson, RunSchema } from '../src/files.ts';
import type { Launch } from '../src/run.ts';
import { fakeModel, type FakeModel, type Step } from './helpers/fake-model.ts';
import { makeProject } from './helpers/project.ts';

const KEY = 'sk-very-private';
const PNG = Buffer.from('png');

/** A page that says "Mug Shop", wherever the browser goes. */
const launch = (async () => {
  let current = 'about:blank';
  const page = {
    id: 'page-1',
    goto: async (url: string) => void (current = url),
    url: () => current,
    title: async () => 'Shop',
    screenshot: async () => PNG,
    evaluate: async (expr: unknown) =>
      typeof expr === 'function' ? 'text' : { ok: true, text: 'Mug Shop', truncated: false },
    waitForTimeout: async () => {},
    waitForLoadState: async () => {},
    close: async () => {},
  };
  return {
    context: { activePage: async () => page, pages: async () => [page] },
    takeRefusal: () => null,
    close: async () => {},
  };
}) as unknown as Launch;

const finish: Step[] = [
  {
    calls: [
      {
        name: 'evaluate_check',
        arguments: {
          check: 'heading',
          status: 'passed',
          evidence: 'It says Mug Shop.',
          locator: { text: 'Mug Shop' },
        },
      },
    ],
  },
  { calls: [{ name: 'finish_run', arguments: { summary: 'Fine.' } }] },
];

type Runner = { base: string; close(): void };
const runners = new Map<string, Runner>();
/** Set to have the next containers fail to boot. */
let broken = false;
let destroyed = 0;
let modelUrl = '';

async function boot(secret: string): Promise<void> {
  const { server } = createRunner({ secret, launch });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  runners.set(secret, {
    base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  });
}

let mf: Miniflare;
let service: string;
const dirs: string[] = [];
const models: FakeModel[] = [];

before(async () => {
  const bundle = await build({
    entryPoints: [join(import.meta.dirname, 'helpers/cloud-worker.ts')],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    external: ['cloudflare:workers'],
  });
  mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: bundle.outputFiles[0]!.text,
      compatibilityDate: '2026-12-01',
      compatibilityFlags: ['nodejs_compat'],
      bindings: { MAX_CONCURRENT_RUNS: '2', MAX_RUN_MINUTES: '60' },
      d1Databases: ['DB'],
      r2Buckets: ['RESULTS'],
      durableObjects: { RUNS: { className: 'RunContainer', useSQLite: true } },
      serviceBindings: {
        async RUNNER(request) {
          const url = new URL(request.url);
          const secret = request.headers.get('x-aictors-runner') ?? '';
          if (url.pathname === '/__destroy') {
            destroyed += 1;
            return new MfResponse('ok');
          }
          if (url.pathname === '/__boot') {
            if (broken) return new MfResponse('no', { status: 500 });
            await boot(secret);
            return new MfResponse('ok');
          }
          const runner = runners.get(secret);
          if (!runner) return new MfResponse('gone', { status: 502 });
          let body = request.method === 'POST' ? await request.text() : undefined;
          // The schema wants a public model address; the fake one is on this computer.
          if (body) body = body.replace('https://model.example.com/v1', modelUrl);
          const res = await fetch(runner.base + url.pathname, {
            method: request.method,
            headers: { 'x-aictors-runner': secret },
            body,
          });
          return new MfResponse(await res.arrayBuffer(), { status: res.status });
        },
      },
    })
  );
  service = (await mf.ready).href.replace(/\/$/, '');
  const db = await mf.getD1Database('DB');
  const sql = await readFile(
    join(import.meta.dirname, '../cloud/migrations/0001_init.sql'),
    'utf8'
  );
  for (const statement of sql.replace(/^--.*$/gm, '').split(';')) {
    if (statement.trim()) await db.prepare(statement).run();
  }
  for (const [token, workspace, revoked] of [
    ['one', 'first', null],
    ['two', 'second', null],
    ['old', 'first', '2026-01-01'],
  ]) {
    await db
      .prepare('INSERT INTO tokens VALUES (?, ?, ?, ?, ?)')
      .bind(createHash('sha256').update(token!).digest('hex'), workspace, 'test', 'now', revoked)
      .run();
  }
});

after(async () => {
  await mf.dispose();
  for (const runner of runners.values()) runner.close();
  await Promise.all(models.map((m) => m.close()));
  await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
});

async function useModel(script: Parameters<typeof fakeModel>[0], delay = 0): Promise<void> {
  const model = await fakeModel(script, delay);
  models.push(model);
  modelUrl = model.url;
}

const connection: Connection = {
  provider: 'openai',
  model: 'fake',
  baseUrl: 'https://model.example.com/v1',
  apiKey: KEY,
  keySource: 'env',
};

async function project(actor: Record<string, unknown> = {}): Promise<string> {
  const dir = await makeProject({
    '.aictors/aictors.json': JSON.stringify({
      format: 'aictors/1',
      local_base_url: 'http://localhost:3000',
    }),
    '.aictors/actors/shopper.json': JSON.stringify({ name: 'Shopper', ...actor }),
    '.aictors/checklists/shop.json': JSON.stringify({
      name: 'Shop',
      actor: 'shopper',
      url: 'https://shop.example.com/mugs',
      instructions: 'Look around.',
      checks: [{ key: 'heading', description: 'The page has a heading' }],
    }),
  });
  dirs.push(dir);
  return dir;
}

const client = (token = 'one') => new CloudClient({ url: service, token });
const refused = (status: number) => (err: Error & { status?: number }) => err.status === status;

test('a run goes to the cloud, and its files come home as a cloud run', async () => {
  await useModel(finish);
  const dir = await project();
  const request = await buildRequest({
    project: dir,
    checklist: 'shop',
    connection,
    url: 'https://preview.example.com',
  });
  const started = await client().start(request);
  assert.equal(started.status, 'running');
  assert.equal(started.url, 'https://preview.example.com/mugs');

  const before = destroyed;
  const done = await client().follow(started.id, undefined, 200);
  assert.deepEqual([done.status, done.outcome, done.error], ['completed', 'passed', null]);
  assert.ok(done.finished_at);
  assert.ok(done.files!.includes('shots/heading.png'));

  const id = await saveCloudRun(client(), dir, done);
  const folder = join(dir, '.aictors/runs', id!);
  const run = await readJson(join(folder, 'run.json'), RunSchema);
  assert.equal(run.id, id);
  assert.equal(run.runner.kind, 'cloud');
  assert.equal(run.runner.run_id, started.id);
  assert.equal(run.url, 'https://preview.example.com/mugs');
  assert.equal(run.score?.outcome, 'passed');
  assert.equal(run.pid, undefined);
  assert.deepEqual(await readFile(join(folder, 'shots/heading.png')), PNG);
  const again = await saveCloudRun(client(), dir, done);
  assert.equal(again, `${id}-2`, 'an earlier folder is never written over');
  assert.equal((await readdir(join(dir, '.aictors/runs'))).length, 2);

  for (let i = 0; i < 50 && destroyed === before; i++)
    await new Promise((ok) => setTimeout(ok, 50));
  assert.equal(destroyed, before + 1, 'the container is destroyed');

  // The key is nowhere the service keeps anything.
  const db = await mf.getD1Database('DB');
  const rows = await db.prepare('SELECT * FROM runs').all();
  assert.ok(!JSON.stringify(rows.results).includes(KEY));
  const bucket = await mf.getR2Bucket('RESULTS');
  for (const { key } of (await bucket.list()).objects) {
    assert.ok(!(await (await bucket.get(key))!.text()).includes(KEY), key);
  }

  // Another workspace sees none of it.
  await assert.rejects(client('two').get(started.id), refused(404));
  await assert.rejects(client('two').file(started.id, 'run.json'), refused(404));
  await assert.rejects(client('two').stop(started.id), refused(404));
});

test('a token is needed, and a revoked one is not one', async () => {
  const id = '00000000-0000-0000-0000-000000000000';
  for (const token of ['wrong', 'old']) {
    await assert.rejects(client(token).get(id), refused(401));
  }
  assert.equal((await fetch(`${service}/v1/runs`)).status, 401);
  assert.equal((await fetch(`${service}/health`)).status, 200);
});

test('a workspace has a limit, and stop frees a place', async () => {
  await useModel(() => ({ calls: [{ name: 'read_page', arguments: {} }] }), 50);
  const request = await buildRequest({ project: await project(), checklist: 'shop', connection });
  const [a, b, c] = await Promise.allSettled([1, 2, 3].map(() => client('two').start(request)));
  const started = [a, b, c].filter((r) => r!.status === 'fulfilled').map((r) => r!.value!);
  assert.equal(started.length, 2, 'two of three at once');
  await Promise.all(started.map((r) => client('two').stop(r.id)));
  for (const { id } of started) {
    assert.equal((await client('two').follow(id, undefined, 200)).status, 'stopped');
  }
});

test('a container that will not boot is an error, and gives its place back', async () => {
  const request = await buildRequest({ project: await project(), checklist: 'shop', connection });
  broken = true;
  try {
    // More times than the limit: a place that was kept would answer 429.
    for (let i = 0; i < 3; i++) await assert.rejects(client().start(request), refused(503));
  } finally {
    broken = false;
  }
});

test('a container that dies fails its run rather than leaving it running', async () => {
  await useModel(() => ({ calls: [{ name: 'read_page', arguments: {} }] }), 50);
  const request = await buildRequest({ project: await project(), checklist: 'shop', connection });
  const known = new Set(runners.keys());
  const { id } = await client().start(request);
  const secret = [...runners.keys()].find((k) => !known.has(k))!;
  runners.get(secret)!.close();
  runners.delete(secret);
  const done = await client().follow(id, undefined, 200);
  assert.equal(done.status, 'failed');
  assert.match(done.error!, /stopped before the run finished/);
});

test('the service checks a request itself, and never repeats the key', async () => {
  const good = await buildRequest({ project: await project(), checklist: 'shop', connection });
  const post = (body: string) =>
    fetch(`${service}/v1/runs`, {
      method: 'POST',
      headers: { authorization: 'Bearer one' },
      body,
    });
  const privateSite = structuredClone(good);
  privateSite.definition.url = 'http://169.254.169.254/latest';
  for (const [body, status] of [
    [JSON.stringify(privateSite), 400],
    [JSON.stringify({ ...good, [KEY.replaceAll('-', '')]: 1, connection: { api_key: KEY } }), 400],
    ['{', 400],
    ['x'.repeat(1_000_001), 413],
  ] as const) {
    const res = await post(body);
    assert.equal(res.status, status);
    assert.ok(!(await res.text()).includes(KEY));
  }
});

test('what the cloud cannot do is refused before anything is sent', async () => {
  const refuses = async (options: Parameters<typeof buildRequest>[0], message: RegExp) =>
    assert.rejects(buildRequest(options), message);
  const dir = await project();
  const base = { project: dir, checklist: 'shop', connection };
  await refuses({ ...base, url: 'http://localhost:3000' }, /only reach a public address/);
  await refuses(
    { ...base, connection: { ...connection, baseUrl: 'https://localhost:11434/v1' } },
    /model on this computer/
  );
  await refuses({ ...base, project: await project({ persist_login: true }) }, /keeps its login/);
  await refuses({ ...base, maxSteps: 5000 }, /max_steps/);
  assert.ok(RunRequestSchema.safeParse(await buildRequest(base)).success);

  assert.throws(() => cloudService({}), /AICTORS_CLOUD_URL/);
  assert.throws(
    () => cloudService({ AICTORS_CLOUD_URL: 'http://cloud.example.com', AICTORS_CLOUD_TOKEN: 't' }),
    /https/
  );
});

/**
 * The cloud container's runner, in this process: the secret, one run per
 * container, a run in headless Chrome against a fake model, Stop, and nothing
 * served but a run's own files.
 */

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';

import { createRunner, SECRET_HEADER } from '../cloud/container/server.ts';
import type { RunnerStatus } from '../src/cloud-protocol.ts';
import type { Launch } from '../src/run.ts';
import { fakeModel, type Step } from './helpers/fake-model.ts';

const closers: Array<() => unknown> = [];
after(() => Promise.all(closers.map((c) => c())));

async function listen(server: ReturnType<typeof createServer>): Promise<string> {
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  closers.push(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** Enough of a browser for the runner to open and close. */
const launch = (async () => ({
  context: { activePage: async () => undefined, pages: async () => [] },
  takeRefusal: () => null,
  close: async () => {},
})) as unknown as Launch;

async function runner(options: { launch?: Launch } = { launch }) {
  const base = await listen(createRunner({ secret: 's3cret', ...options }).server);
  const call = (path: string, init: RequestInit = {}) =>
    fetch(base + path, { ...init, headers: { [SECRET_HEADER]: 's3cret' } });
  const finished = async (): Promise<RunnerStatus> => {
    for (let i = 0; i < 300; i++) {
      const status = (await (await call('/status')).json()) as RunnerStatus;
      if (status.done) return status;
      await new Promise((ok) => setTimeout(ok, 100));
    }
    throw new Error('The run did not finish.');
  };
  return { base, call, finished };
}

const request = (page: string, model: string) => ({
  id: 'cloud-1',
  request: {
    checklist: 'shop',
    definition: {
      name: 'Shop',
      actor: 'shopper',
      url: page,
      instructions: 'Look around.',
      checks: [{ key: 'heading', description: 'The page has a heading' }],
    },
    actor: { name: 'Shopper' },
    safety: 'third_party',
    model_screenshots: 'on_request',
    connection: { provider: 'openai', model: 'fake', base_url: model, api_key: 'sk-private' },
  },
});

const pass: Step[] = [
  { calls: [{ name: 'read_page', arguments: {} }] },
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

test('nothing is answered without the secret', async () => {
  const { base } = await runner();
  for (const path of ['/health', '/status', '/files/run.json']) {
    assert.equal((await fetch(base + path)).status, 403);
    assert.equal((await fetch(base + path, { headers: { [SECRET_HEADER]: 'no' } })).status, 403);
  }
});

test('a run in Chrome leaves its files, says it ran in the cloud and never holds the key', async () => {
  const page = await listen(
    createServer((_, res) => {
      res.setHeader('content-type', 'text/html');
      res.end('<title>Shop</title><h1>Mug Shop</h1>');
    })
  );
  const model = await fakeModel(pass);
  closers.push(model.close);
  const { call, finished } = await runner({});
  const body = JSON.stringify(request(page, model.url));
  assert.equal((await call('/run', { method: 'POST', body })).status, 202);
  assert.equal((await call('/run', { method: 'POST', body })).status, 409, 'one run each');

  const status = await finished();
  assert.deepEqual(
    [status.status, status.outcome, status.error],
    ['completed', 'passed', null],
    JSON.stringify(status)
  );
  const paths = status.files.map((f) => f.path);
  for (const path of ['run.json', 'activity.jsonl', 'shots/heading.png']) {
    assert.ok(paths.includes(path), path);
    const text = await (await call(`/files/${path}`)).text();
    assert.ok(!text.includes('sk-private'), `${path} holds the key`);
  }
  const run = await (await call('/files/run.json')).json();
  assert.equal(run.runner.kind, 'cloud');
  assert.equal(run.runner.run_id, 'cloud-1');
  assert.equal(model.requests[0]!.authorization, 'Bearer sk-private');

  for (const path of ['..%2f..%2faictors.json', 'aictors.json', 'shots/../run.json.tmp']) {
    assert.equal((await call(`/files/${path}`)).status, 404, path);
  }
});

test('stop ends the run', async () => {
  const model = await fakeModel(() => ({ calls: [{ name: 'read_page', arguments: {} }] }), 50);
  closers.push(model.close);
  const { call, finished } = await runner();
  const body = JSON.stringify(request('https://shop.example.com/', model.url));
  await call('/run', { method: 'POST', body });
  assert.equal((await call('/stop', { method: 'POST' })).status, 202);
  assert.equal((await finished()).status, 'stopped');
});

test('a browser that will not open fails the run, with the reason', async () => {
  const { call, finished } = await runner({
    launch: async () => {
      throw new Error('No browser here.');
    },
  });
  const body = JSON.stringify(request('https://shop.example.com/', 'https://model.example.com'));
  await call('/run', { method: 'POST', body });
  const status = await finished();
  assert.deepEqual([status.status, status.error], ['failed', 'No browser here.']);
});

/**
 * Pages that are not all there when the actor acts, in real headless Chrome:
 * what is waited for, and what is said of a page when the wait was not enough.
 * Skipped, saying so, on a machine without Chrome.
 */

import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { after, before, describe, test, type TestContext } from 'node:test';

import type { LocalSession } from '../src/run.ts';
import { auditProject, audits, clickButton, startInChrome } from './helpers/audit.ts';

/** Fields and problems only a page with its content has. */
const CONTENT = `<h1 style="font-size:60px">Real content that is large</h1>
  <img src="data:," width="400" height="400"><input><input>`;
const page = (body: string, script = '') =>
  `<!doctype html><html lang="en"><title>Shop</title><div id="root">${body}</div>
   <script>const draw = () => { root.innerHTML = ${JSON.stringify(CONTENT)}; }; ${script}</script>`;
const LOADING = '<h1>Loading</h1>';

const PAGES: Record<string, string> = {
  '/home': page('<h1>Home</h1>'),
  '/slow': page(LOADING, `fetch('/wait/1500').then(draw);`),
  '/fast': page(LOADING, `fetch('/wait/0').then(draw);`),
  // One answer, then a wait for the next that outlasts ours.
  '/chain': page(LOADING, `fetch('/wait/300').then(() => fetch('/hang/content')).then(draw);`),
  // The same, reached by a client-side route.
  '/routes': page(
    '<h1>Home</h1><button onclick="go()">Cart</button>',
    `const go = () => {
       history.pushState({}, '', '/cart');
       root.innerHTML = '<h1>Loading</h1>';
       fetch('/hang/cart').then(draw);
     };`
  ),
  '/to-stream': page('<h1>Home</h1><button onclick="location.href = \'/stream\'">Stream</button>'),
  '/image': page(`${CONTENT}<img src="/hang/hero.png" alt="Hero" width="600" height="600">`),
  '/go': page('<h1>Checking</h1>', `fetch('/wait/800').then(() => { location.href = '/dash'; });`),
  '/dash': page(
    '<h1>Dashboard</h1><input aria-label="Search">',
    `addEventListener('keydown', () => root.insertAdjacentHTML('beforeend', '<input><input>'));`
  ),
  '/buy': page(
    '<h1>Buy</h1><button onclick="fetch(\'/bought\')">Place order</button>',
    `fetch('/hang/offers');`
  ),
  // Busy, but all there.
  '/poll': page(CONTENT, `(async () => { for (;;) await fetch('/wait/50'); })();`),
  '/poll-uncached': page(
    CONTENT,
    `(async () => { for (;;) await fetch('/wait/50?t=' + Date.now()); })();`
  ),
  '/long-poll': page(CONTENT, `fetch('/once').then(() => fetch('/once'));`),
  '/events': page(CONTENT, `new EventSource('/stream-of-events');`),
  '/analytics': page(
    CONTENT,
    `fetch('/collect', { method: 'POST', body: '{}' }); navigator.sendBeacon('/hang/b', '');`
  ),
  // Looks just like /chain.
  '/long-poll-first': page(CONTENT, `fetch('/hang/news');`),
};

let site: Server;
let base = '';
let bought = 0;
const dirs: string[] = [];

before(async () => {
  const asked = new Set<string>();
  site = createServer((req, res) => {
    const path = req.url!.split('?')[0]!;
    if (path === '/bought') bought += 1;
    const wait = /^\/wait\/(\d+)$/.exec(path);
    if (wait) return setTimeout(() => res.end('ok'), Number(wait[1]));
    if (path === '/once' && !asked.has(path)) return asked.add(path) && res.end('ok');
    if (path === '/stream-of-events')
      return res.writeHead(200, { 'Content-Type': 'text/event-stream' }).write('data: 1\n\n');
    if (path === '/stream') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.write(
        `<!doctype html><html lang="en"><title>S</title><h1>Shop</h1><p>${' '.repeat(5_000)}`
      );
    }
    if (PAGES[path]) return res.writeHead(200, { 'Content-Type': 'text/html' }).end(PAGES[path]);
    if (!/^\/(hang\/|once|collect)/.test(path)) res.writeHead(404).end();
  });
  await new Promise<void>((ok) => site.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});

after(async () => {
  site?.closeAllConnections();
  site?.close();
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

/** A run started on a page of the site, or null, with the test skipped, without Chrome. */
async function open(t: TestContext, start: string) {
  const dir = await auditProject(base, start);
  dirs.push(dir);
  const started = await startInChrome(t, dir);
  if (!started) return null;
  const measured = async (path: string) => {
    const found = (await audits(dir, started.id)).pages.find((p) => p.url === `${base}${path}`);
    assert.ok(found, `${path} was measured`);
    return found;
  };
  return { ...started, dir, measured };
}

/** What a page that was still loading is recorded as. */
const UNSETTLED = { settled: false, fields: null, issues: null };

const act = (session: LocalSession) => session.browserTool('key', { text: 'Tab' });

describe('a page still loading', { concurrency: 4 }, () => {
  test('a slower API gives the same page, painted later', async (t) => {
    const run = await open(t, '/fast');
    if (!run) return;
    await act(run.session);
    // Acting at once, before the content is there.
    await run.session.browserTool('navigate', { url: `${base}/slow` });
    await act(run.session);
    const [fast, slow] = [await run.measured('/fast'), await run.measured('/slow')];
    assert.equal(fast.settled, true);
    assert.deepEqual(fast.fields, { total: 2, required: 0 });
    assert.deepEqual(fast.issues!.map((i) => i.rule).sort(), ['image-alt', 'label']);
    assert.deepEqual([slow.settled, slow.fields, slow.issues], [true, fast.fields, fast.issues]);
    assert.ok(slow.load!.lcp_ms! >= 1_500, `${slow.load!.lcp_ms} ms`);
    assert.ok(fast.load!.lcp_ms! < 1_500, `${fast.load!.lcp_ms} ms`);
  });

  test('content that outlasts the wait leaves the page unmeasured, not empty', async (t) => {
    const run = await open(t, '/chain');
    if (!run) return;
    const finished = await run.session.finishRun({ summary: 'Looked.' });
    const { load, settled, fields, issues } = await run.measured('/chain');
    assert.deepEqual({ settled, fields, issues }, UNSETTLED);
    assert.deepEqual([load!.lcp_ms, load!.cls], [null, null]);
    assert.ok(load!.ttfb_ms! >= 0);
    assert.doesNotMatch(finished, /main content|accessibility/);
  });

  test('so does content a client-side route is waiting for', async (t) => {
    const run = await open(t, '/routes');
    if (!run) return;
    // Long enough for the first page to have its content.
    await new Promise((ok) => setTimeout(ok, 2_200));
    await clickButton(run.session, 'Cart');
    await act(run.session);
    assert.equal((await run.measured('/routes')).settled, true);
    const { load, settled, fields, issues } = await run.measured('/cart');
    assert.deepEqual({ settled, fields, issues }, UNSETTLED);
    assert.equal(load, null);
  });

  test('and a document still being sent', async (t) => {
    const run = await open(t, '/to-stream');
    if (!run) return;
    await clickButton(run.session, 'Stream');
    await act(run.session);
    const { settled, fields, issues } = await run.measured('/stream');
    assert.deepEqual({ settled, fields, issues }, UNSETTLED);
  });

  test('an image still loading leaves out only the largest paint', async (t) => {
    const run = await open(t, '/image');
    if (!run) return;
    await act(run.session);
    const { load, settled, fields, issues } = await run.measured('/image');
    assert.deepEqual([settled, load!.lcp_ms, fields!.total], [true, null, 2]);
    assert.equal(typeof load!.cls, 'number');
    assert.equal(issues!.length, 2);
  });

  test('polls, event streams and analytics do not make a page look unfinished', async (t) => {
    const run = await open(t, '/home');
    if (!run) return;
    const busy = ['/poll', '/poll-uncached', '/long-poll', '/events', '/analytics'];
    for (const path of [...busy, '/long-poll-first']) {
      await run.session.browserTool('navigate', { url: `${base}${path}` });
    }
    await act(run.session);
    for (const path of busy) {
      const { settled, load, fields, issues } = await run.measured(path);
      assert.deepEqual([settled, fields?.total, issues?.length], [true, 2, 2], path);
      assert.ok(load!.lcp_ms! > 0, path);
    }
    // A first request that hangs may be the content, so it is taken to be.
    assert.equal((await run.measured('/long-poll-first')).settled, false);
  });

  test('a page that moves on during the wait gives way to the next, before the action', async (t) => {
    const run = await open(t, '/go');
    if (!run) return;
    await act(run.session);
    await act(run.session);
    const { pages } = await audits(run.dir, run.id);
    assert.deepEqual(
      pages.map((p) => p.url),
      [`${base}/dash`]
    );
    assert.equal(pages[0]!.fields!.total, 1);
  });

  test('a click is not sent once the run is stopped during the wait', async (t) => {
    const run = await open(t, '/buy');
    if (!run) return;
    const { text } = await run.session.browserTool('read_page', { filter: 'all' });
    const ref = text.match(/button "Place order"[^\n]*?\b(ref_\d+)/)![1]!;
    const clicking = run.session.browserTool('click', { ref });
    await new Promise((ok) => setTimeout(ok, 200));
    await mkdir(join(run.dir, '.aictors', '.live'), { recursive: true });
    await writeFile(join(run.dir, '.aictors', '.live', 'stop'), run.id);
    const at = performance.now();
    assert.match((await clicking).text, /stopped from the viewer/);
    assert.ok(performance.now() - at < 1_500);
    assert.equal(bought, 0);
  });
});

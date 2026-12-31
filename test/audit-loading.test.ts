/**
 * Pages that are not all there when the actor acts, in real headless Chrome:
 * what is waited for, and what is said of a page when the wait was not enough.
 * Skipped, saying so, on a machine without Chrome.
 */

import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { after, before, describe, test, type TestContext } from 'node:test';

import type { LocalSession } from '../src/run.ts';
import { auditProject, audits, auditsText, clickButton, startInChrome } from './helpers/audit.ts';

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
  '/buy': page('<h1>Buy</h1>', `fetch('/hang/offers');`),
  // Late news moves the buttons down by one, once the test lets it (`clickBefore`).
  '/shift': page(
    `<style>* { margin: 0; padding: 0 } button, p { display: block; height: 80px; width: 300px }</style>
     <div id="news"></div>
     <button onclick="fetch('/hit/keep')">Keep shopping</button>
     <button onclick="fetch('/hit/order')">Place order</button>`,
    `fetch('/held/news').then(() => { news.innerHTML = '<p>News</p>'; });`
  ),
  '/redrawn': page(
    `<button onclick="fetch('/hit/redrawn')">Pay</button>`,
    `const was = root.innerHTML; fetch('/held/redraw').then(() => { root.innerHTML = was; });`
  ),
  '/toast': page(
    '<p id="toast">Saving your order</p>',
    `fetch('/wait/1500').then(() => { toast.remove(); });`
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
/** Paths under /hit/, /bought and /flaky, as they were asked for. */
const hits: string[] = [];
const dirs: string[] = [];

/** Requests under /held/, unanswered until a test answers them. */
const held = new Map<string, ServerResponse>();

/** Milliseconds that `/wait/<ms>` can take to answer. */
const WAITS = [0, 50, 300, 800, 1500];

before(async () => {
  const asked = new Set<string>();
  site = createServer((req, res) => {
    const path = req.url!.split('?')[0]!;
    if (/^\/(hit\/|bought|flaky)/.test(path)) hits.push(path);
    if (path === '/flaky') {
      // An error page with a problem of its own, then the real one.
      const first = hits.filter((p) => p === path).length === 1;
      const [status, html] = first
        ? [500, page('<h1>Oops</h1><img src="data:,">')]
        : [200, page(CONTENT)];
      return res.writeHead(status, { 'Content-Type': 'text/html' }).end(html);
    }
    if (path.startsWith('/held/')) return held.set(path, res);
    const wait = WAITS.find((ms) => path === `/wait/${ms}`);
    if (wait !== undefined) return setTimeout(() => res.end('ok'), wait);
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
/** What an actor does between steps, for a moment or for the seconds a model takes. */
const think = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

describe('a page still loading', { concurrency: 4 }, () => {
  test('a slower API gives the same page, painted later', async (t) => {
    const run = await open(t, '/fast');
    if (!run) return;
    await think(1_000);
    await act(run.session);
    // One actor thinks until the content is there; another leaves at once, which waits for it.
    await run.session.browserTool('navigate', { url: `${base}/slow` });
    await think(2_500);
    await act(run.session);
    const leaving = await open(t, '/slow');
    await leaving!.session.finishRun({ summary: 'Looked.' });
    const fast = await run.measured('/fast');
    assert.equal(fast.settled, true);
    assert.deepEqual(fast.fields, { total: 2, required: 0 });
    assert.deepEqual(fast.issues!.map((i) => i.rule).sort(), ['image-alt', 'label']);
    assert.ok(fast.load!.lcp_ms! < 1_500, `${fast.load!.lcp_ms} ms`);
    for (const slow of [await run.measured('/slow'), await leaving!.measured('/slow')]) {
      assert.deepEqual([slow.settled, slow.fields, slow.issues], [true, fast.fields, fast.issues]);
      assert.ok(slow.load!.lcp_ms! >= 1_500, `${slow.load!.lcp_ms} ms`);
    }
  });

  test('a click is never held back, so late content cannot move its target', async (t) => {
    const run = await open(t, '/shift');
    if (!run) return;
    // The content is late by the click, not by the page, so a slow machine still clicks first.
    const clickBefore = async (path: string, target: Record<string, unknown>) => {
      while (!held.has(path)) await think(20);
      await think(300);
      const at = performance.now();
      const late = setTimeout(() => held.get(path)!.end('ok'), 1_500);
      t.after(() => clearTimeout(late));
      const { isError } = await run.session.browserTool('click', target);
      return { isError, ms: performance.now() - at };
    };
    const { ms } = await clickBefore('/held/news', { x: 100, y: 120 });
    // The step's own pause and picture, and no wait for the news.
    assert.ok(ms < 1_100, `${ms} ms`);
    await run.session.browserTool('navigate', { url: `${base}/redrawn` });
    const { text } = await run.session.browserTool('read_page', { filter: 'all' });
    const ref = text.match(/button "Pay"[^\n]*?\b(ref_\d+)/)![1]!;
    assert.equal((await clickBefore('/held/redraw', { ref })).isError, false);
    assert.deepEqual(
      hits.filter((p) => p.startsWith('/hit/')),
      ['/hit/order', '/hit/redrawn']
    );
    for (const path of ['/shift', '/redrawn']) {
      const { settled, fields, issues } = await run.measured(path);
      assert.deepEqual({ settled, fields, issues }, UNSETTLED, path);
    }
  });

  test('evidence that is about to go is found while it is there', async (t) => {
    const run = await open(t, '/toast');
    if (!run) return;
    await think(300);
    const reply = await run.session.evaluateCheck({
      check: 'heading',
      status: 'passed',
      evidence: 'It says so.',
      locator: { text: 'Saving your order' },
    });
    assert.match(reply, /^Recorded \[heading\] as passed/);
    assert.equal((await run.measured('/toast')).settled, false);
  });

  test('an error page is not taken for the page, which can be measured later', async (t) => {
    const run = await open(t, '/flaky');
    if (!run) return;
    await think(600);
    await act(run.session);
    assert.equal(await auditsText(run.dir, run.id), null);
    await run.session.browserTool('navigate', { url: `${base}/flaky` });
    assert.equal(await auditsText(run.dir, run.id), null);
    await think(1_000);
    await act(run.session);
    const { settled, fields } = await run.measured('/flaky');
    assert.deepEqual([settled, fields!.total], [true, 2]);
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
    await think(300);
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
    await think(300);
    await act(run.session);
    const { settled, fields, issues } = await run.measured('/stream');
    assert.deepEqual({ settled, fields, issues }, UNSETTLED);
  });

  test('an image still loading leaves out only the largest paint', async (t) => {
    const run = await open(t, '/image');
    if (!run) return;
    await think(1_000);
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
    await think(300);
    await act(run.session);
    for (const path of busy) {
      const { settled, load, fields, issues } = await run.measured(path);
      assert.deepEqual([settled, fields?.total, issues?.length], [true, 2, 2], path);
      assert.ok(load!.lcp_ms! > 0, path);
    }
    // A first request that hangs may be the content, so it is taken to be.
    assert.equal((await run.measured('/long-poll-first')).settled, false);
  });

  test('a page that moves on by itself gives way to the next', async (t) => {
    const thinks = await open(t, '/go');
    if (!thinks) return;
    await think(2_500);
    // The first key opens a dialog on /dash, too late to count.
    await act(thinks.session);
    await act(thinks.session);
    const leaves = await open(t, '/go');
    await leaves!.session.finishRun({ summary: 'Looked.' });
    for (const run of [thinks, leaves!]) {
      const { pages } = await audits(run.dir, run.id);
      assert.deepEqual(
        pages.map((p) => p.url),
        [`${base}/dash`]
      );
      assert.equal(pages[0]!.fields!.total, 1);
    }
  });

  test('back leaves at once, before a loading page can send the actor somewhere else', async (t) => {
    const run = await open(t, '/home');
    if (!run) return;
    await run.session.browserTool('navigate', { url: `${base}/go` });
    const back = await run.session.browserTool('navigate', { url: 'back' });
    // Waiting for /go would let it redirect to /dash, and back would then be /go.
    assert.match(back.text, new RegExp(`${base}/home`));
  });

  test('nowhere is gone to once the run is stopped during the wait', async (t) => {
    const run = await open(t, '/buy');
    if (!run) return;
    const going = run.session.browserTool('navigate', { url: `${base}/bought` });
    await think(200);
    await mkdir(join(run.dir, '.aictors', '.live'), { recursive: true });
    await writeFile(join(run.dir, '.aictors', '.live', 'stop'), run.id);
    const at = performance.now();
    assert.match((await going).text, /stopped from the viewer/);
    assert.ok(performance.now() - at < 1_500);
    assert.ok(!hits.includes('/bought'));
  });
});

/**
 * Pages measured while a checklist run goes (audits.json): against a small site
 * in real headless Chrome, skipped, saying so, on a machine without it; and on a
 * fake browser for what must hold when measuring itself goes wrong.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

import { type BrowserContext, chromium } from 'playwright-core';

import type { PageAudit } from '../src/metrics.ts';
import { isProductPage, LocalSession } from '../src/run.ts';
import {
  audited,
  auditProject,
  audits,
  auditsText,
  clickButton,
  fakeBrowser,
  runId,
  startInChrome,
} from './helpers/audit.ts';

const PAGES: Record<string, { html: string; csp?: string }> = {
  '/': {
    html: `<!doctype html><html lang="en"><title>PAGE-TEXT title</title>
      <h1>PAGE-TEXT heading</h1><img src="/PAGE-TEXT.png" width="40" height="40">
      <form>
        <input type="hidden" name="token" value="PAGE-TEXT">
        <input name="email" value="PAGE-TEXT typed" required>
        <label>Size <select><option>PAGE-TEXT</option></select></label>
        <label>Notes <textarea aria-required="true"></textarea></label>
        <label><input type="radio" name="post" required> Fast</label>
        <label><input type="radio" name="post" required> Slow</label>
        <label><input type="checkbox" style="opacity:0"> Gift wrap</label>
        <input aria-label="Trap" style="position:absolute;left:-9999px">
        <div style="display:none"><input aria-label="Later"></div>
        <input type="submit"><input type="reset"><input type="button" value="B">
      </form>
      <script>
        document.title += ' ' + typeof window.axe;
        const go = () => history.pushState({}, '', '/routed');
      </script>
      <button onclick="go()">Go to the route</button>`,
  },
  // Its form has fields that hide the form's own properties, and an image the document's.
  '/clobbered': {
    html: `<!doctype html><html lang="en"><title>Clobbered</title><h1>Clobbered</h1>
      <img name="querySelectorAll" alt=""><img name="readyState" alt="">
      <form><input name="shadowRoot"><input name="shadowRoot"><input name="localName">
      <input name="querySelectorAll"></form>
      <div id="host"></div><script>
        host.attachShadow({ mode: 'open' }).innerHTML = '<input aria-label="In a shadow root">';
      </script>`,
  },
  // Drawn from an API, with more to open, as many apps are.
  '/app': {
    html: `<!doctype html><html lang="en"><title>App</title><div id="root"><h1>Loading</h1></div>
      <script>
        fetch('/api').then(() => {
          root.innerHTML = \`<h1 style="font-size:60px">Real content that is large</h1>
            <img src="data:," width="400" height="400"><input><input>
            <button onclick="more.hidden = false">More</button>
            <div id="more" hidden><input><input><img src="data:," width="9" height="9"></div>\`;
        });
      </script>`,
  },
  '/strict': {
    csp: "default-src 'none'; script-src 'none'",
    html: `<!doctype html><html lang="en"><title>Strict</title><h1>Strict</h1><input>`,
  },
  '/big': {
    html: `<!doctype html><html lang="en"><title>Big</title><h1>Big</h1>
      ${'<div><p style="color:#999">Row <a href="#">link</a> <input></p></div>'.repeat(20_000)}`,
  },
};

let site: Server;
let base = '';
const dirs: string[] = [];

before(async () => {
  site = createServer((req, res) => {
    if (req.url === '/api') return res.end('ok');
    const page = PAGES[(req.url ?? '/').split('?')[0]!];
    res
      .writeHead(page ? 200 : 404, {
        'Content-Type': 'text/html',
        ...(page?.csp ? { 'Content-Security-Policy': page.csp } : {}),
      })
      .end(page?.html ?? 'Not found');
  });
  await new Promise<void>((ok) => site.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});

after(async () => {
  site?.closeAllConnections();
  site?.close();
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

async function project(start = '/'): Promise<string> {
  const dir = await auditProject(base, start);
  dirs.push(dir);
  return dir;
}

const path = (audit: PageAudit) => audit.url.replace(base, '');

test('each page of the product is measured once, with none of its text', async (t) => {
  const dir = await project();
  const started = await startInChrome(t, dir);
  if (!started) return;
  const { session, id } = started;

  // Not on arrival: reading is not acting.
  await session.browserTool('get_page_text', {});
  assert.equal(await auditsText(dir, id), null);

  // A page that allows no scripts at all is measured the same way as others.
  await session.browserTool('navigate', { url: `${base}/strict?token=PAGE-TEXT` });
  const [home] = (await audits(dir, id)).pages;
  assert.equal(home!.url, `${base}/`);
  assert.deepEqual(home!.issues!.map((i) => [i.rule, i.impact, i.count]).sort(), [
    ['image-alt', 'critical', 1],
    ['label', 'critical', 1],
    ['target-size', 'serious', 1],
  ]);
  // The email, the select, the notes, one pair of radios and the gift wrap box.
  assert.deepEqual(home!.fields, { total: 5, required: 3 });
  assert.ok(home!.load!.ttfb_ms! >= 0);
  assert.ok(home!.load!.lcp_ms! > 0);
  assert.equal(home!.load!.cls, 0);

  // Back again: once is enough.
  await session.browserTool('navigate', { url: `${base}/` });
  assert.doesNotMatch((await session.browserTool('get_page_text', {})).text, /function|object/);
  // A route the page changes to by itself has no load of its own.
  await clickButton(session, 'Go to the route');
  assert.doesNotMatch(await session.finishRun({ summary: 'Looked.' }), /PAGE-TEXT/);

  const { pages } = await audits(dir, id);
  assert.deepEqual(pages.map(path), ['/', '/strict', '/routed']);
  assert.deepEqual(
    pages[1]!.issues!.map((i) => i.rule),
    ['label']
  );
  assert.ok(pages[1]!.load);
  assert.equal(pages[2]!.load, null);
  assert.equal(pages[2]!.fields!.total, 5);
  assert.equal(pages[2]!.issues!.length, 3);
  assert.doesNotMatch((await auditsText(dir, id))!, /PAGE-TEXT|token|<img/);

  const steps = (await readFile(join(dir, '.aictors', 'runs', id, 'activity.jsonl'), 'utf8'))
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as { tool: string; page?: { title: string } });
  // The page's own scripts never see axe-core.
  const titles = steps.flatMap((l) =>
    l.page?.title.startsWith('PAGE-TEXT') ? [l.page.title] : []
  );
  assert.ok(titles.length > 0 && titles.every((title) => title.endsWith('undefined')));
});

test('what the actor opens or cites on a page does not change its measurements', async (t) => {
  const dir = await project('/app');
  const started = await startInChrome(t, dir);
  if (!started) return;
  const { session, id } = started;
  await clickButton(session, 'More');
  const before = await auditsText(dir, id);
  await session.evaluateCheck({
    check: 'heading',
    status: 'passed',
    evidence: 'It is large.',
    locator: { text: 'Real content' },
  });
  await session.finishRun({ summary: 'Looked.' });
  assert.equal(await auditsText(dir, id), before);
  assert.equal((await audits(dir, id)).pages[0]!.fields!.total, 2);
});

test('a page is measured before a check scrolls it to its evidence', async () => {
  const dir = await project();
  const { launch, tried } = fakeBrowser(async (url) => audited(url));
  const session = new LocalSession({ project: dir, launch });
  await session.startRun({ checklist: 'shop' });
  await session.evaluateCheck({
    check: 'heading',
    status: 'failed',
    evidence: 'None.',
    locator: { text: 'Shop' },
  });
  await session.close();
  assert.equal(tried.length, 1);
});

test('names on the page that hide the DOM do not stop it being measured', async (t) => {
  const dir = await project('/clobbered');
  const started = await startInChrome(t, dir);
  if (!started) return;
  await started.session.finishRun({ summary: 'Looked.' });
  const [page] = (await audits(dir, started.id)).pages;
  assert.equal(page!.fields!.total, 5);
  assert.ok(page!.issues!.some((issue) => issue.rule === 'label'));
});

test('a page too big to check is measured without its accessibility', async (t) => {
  const dir = await project();
  const started = await startInChrome(t, dir);
  if (!started) return;
  const { session, id } = started;
  await session.browserTool('navigate', { url: `${base}/big` });
  assert.equal((await session.browserTool('navigate', { url: `${base}/strict` })).isError, false);
  const at = performance.now();
  await session.browserTool('get_page_text', {});
  // Chrome stopped the check, rather than leaving the page busy with it.
  assert.ok(performance.now() - at < 2_000);
  await session.finishRun({ summary: 'Looked.' });
  const { pages } = await audits(dir, id);
  assert.deepEqual(pages.map(path), ['/', '/big', '/strict']);
  assert.equal(pages[1]!.issues, null);
  assert.equal(pages[1]!.fields!.total, 20_000);
  assert.ok(pages[1]!.load);
});

test('a page in a remote Chrome is measured too', async (t) => {
  const profile = await mkdtemp(join(tmpdir(), 'aictors-audit-'));
  dirs.push(profile);
  let chrome: BrowserContext | undefined;
  for (const channel of ['chrome', undefined]) {
    chrome ??= await chromium
      .launchPersistentContext(profile, {
        headless: true,
        args: ['--remote-debugging-port=0'],
        ...(channel ? { channel } : {}),
      })
      .catch(() => undefined);
  }
  if (!chrome) return t.skip('No Chrome on this machine');
  const [port, route] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n');
  process.env.AICTORS_BROWSER_URL = `ws://127.0.0.1:${port}${route}`;
  const dir = await project();
  const session = new LocalSession({ project: dir });
  try {
    const id = runId(await session.startRun({ checklist: 'shop' }));
    await session.finishRun({ summary: 'Looked.' });
    const [home] = (await audits(dir, id)).pages;
    assert.equal(home!.issues!.length, 3);
    assert.ok(home!.load);
    const run = JSON.parse(await readFile(join(dir, '.aictors', 'runs', id, 'run.json'), 'utf8'));
    assert.equal(run.runner.browser, 'remote');
  } finally {
    delete process.env.AICTORS_BROWSER_URL;
    await session.close();
    await chrome.close();
  }
});

test('a public site is still the product after a redirect to www or https, and nothing else is', () => {
  const is = (address: string, origin: string) => isProductPage(address, new Set([origin]));
  assert.ok(is('https://www.example.com/pricing', 'https://example.com'));
  assert.ok(is('https://example.com/', 'https://www.example.com'));
  assert.ok(is('https://www.example.com/', 'http://example.com'));
  assert.ok(!is('http://example.com/', 'https://example.com'), 'never down to http');
  assert.ok(!is('https://app.example.com/', 'https://example.com'));
  assert.ok(!is('https://example.com.evil.test/', 'https://example.com'));
  assert.ok(!is('https://example.com:8443/', 'https://example.com'));
  assert.ok(!is('http://localhost:4000/', 'http://localhost:3000'));
  assert.ok(!is('about:blank', 'https://example.com'));
});

test('only the product is measured, never another site or an interview', async () => {
  const dir = await project();
  const { launch, tried } = fakeBrowser(async (url) => audited(url));
  const session = new LocalSession({ project: dir, launch });
  const id = runId(await session.startRun({ checklist: 'shop' }));
  for (const url of [
    'https://pay.example.net/card',
    // The same site at a glance, and another origin.
    'https://shop.example.com:8443/',
    'https://help.shop.example.com/',
    'http://shop.example.com/',
    'https://shop.example.com/cart?step=1',
    'https://shop.example.com/cart?step=2',
  ]) {
    await session.browserTool('navigate', { url });
  }
  await session.finishRun({ summary: 'Looked.' });
  assert.deepEqual(
    (await audits(dir, id)).pages.map((p) => p.url),
    [`${base}/`, 'https://shop.example.com/cart']
  );
  assert.equal(tried.length, 2);

  await session.startInterview({ interview: 'visit' });
  await session.browserTool('navigate', { url: `${base}/other` });
  await session.close();
  assert.equal(tried.length, 2);
});

test('a resumed run measures again in its new browser, and keeps the pages it does not revisit', async () => {
  const dir = await project();
  const first = new LocalSession({ project: dir, ...fakeBrowser(async (url) => audited(url)) });
  const id = runId(await first.startRun({ checklist: 'shop' }));
  await first.browserTool('navigate', { url: `${base}/cart` });
  await first.browserTool('navigate', { url: `${base}/unfinished` });
  await first.close();
  const before = (await audits(dir, id)).pages;
  assert.deepEqual(before.map(path), ['/', '/cart']);

  // The product may have been fixed in between.
  const { launch } = fakeBrowser(async (url) => ({ ...audited(url), at: 'later' }));
  const second = new LocalSession({ project: dir, launch });
  assert.equal(runId(await second.startRun({ checklist: 'shop', resume: true })), id);
  assert.deepEqual((await audits(dir, id)).pages, before);
  await second.browserTool('navigate', { url: `${base}/unfinished` });
  await second.finishRun({ summary: 'Looked.' });
  await second.close();
  assert.deepEqual(
    (await audits(dir, id)).pages.map((p) => [path(p), p.at]),
    [
      ['/', 'later'],
      ['/cart', before[1]!.at],
      ['/unfinished', 'later'],
    ]
  );
});

test('finish_run says what was measured, and how it compares with the run before', async () => {
  const dir = await project();
  const { launch } = fakeBrowser(async (url) => audited(url));
  const finish = async () => {
    const session = new LocalSession({ project: dir, launch });
    await session.startRun({ checklist: 'shop' });
    const text = await session.finishRun({ summary: 'Looked.' });
    await session.close();
    return text;
  };
  const first = await finish();
  assert.match(first, /verdicts\.\n\nMeasured: .*\d.*\.\n\nNot judged:/);
  assert.doesNotMatch(first, /Compared with/);
  // Runs are told apart by the second they started in.
  await new Promise((ok) => setTimeout(ok, 1_100));
  assert.match(
    await finish(),
    /\n\nMeasured: .*\.\nCompared with the run before: .+\n\nNot judged:/
  );
});

test('a page that moves on while it is measured gives way to the one it moved to', async () => {
  const dir = await project();
  const fake = fakeBrowser(async (url) => {
    if (url.endsWith('/cart')) return audited(url);
    fake.moveTo(`${base}/cart`);
    return null;
  });
  const session = new LocalSession({ project: dir, launch: fake.launch });
  const id = runId(await session.startRun({ checklist: 'shop' }));
  await session.browserTool('key', { text: 'Tab' });
  assert.deepEqual((await audits(dir, id)).pages.map(path), ['/cart']);
  assert.equal(fake.tried.length, 2);
  await session.close();
});

test('a page that never holds still is left out, after two tries before one action', async () => {
  const dir = await project();
  const { launch, tried } = fakeBrowser(async (url) => audited(`${url.split('?')[0]}elsewhere`));
  const session = new LocalSession({ project: dir, launch });
  const id = runId(await session.startRun({ checklist: 'shop' }));
  // Not tried again: by now the actor has acted on it.
  for (let i = 0; i < 3; i++) await session.browserTool('key', { text: 'Tab' });
  await session.close();
  assert.equal(tried.length, 2);
  assert.equal(await auditsText(dir, id), null);
});

test('Stop ends the wait for a page, and nothing more is done to it', async () => {
  const dir = await project();
  // Hangs until it is told to give up, as a driver's wait does; then until later.
  const fake = fakeBrowser(
    (_url, { signal }) =>
      new Promise((ok) => signal!.addEventListener('abort', () => ok(null), { once: true }))
  );
  const session = new LocalSession({ project: dir, launch: fake.launch });
  const id = runId(await session.startRun({ checklist: 'shop' }));
  for (const act of [
    () => session.browserTool('navigate', { url: `${base}/bought` }).then((r) => r.text),
    () =>
      session
        .evaluateCheck({
          check: 'heading',
          status: 'failed',
          evidence: 'None.',
          locator: { text: 'Shop' },
        })
        .catch((err: Error) => err.message),
  ]) {
    const acting = act();
    await new Promise((ok) => setTimeout(ok, 50));
    await writeFile(join(dir, '.aictors', '.live', 'stop'), id);
    const at = performance.now();
    assert.match(await acting, /stopped from the viewer/);
    assert.ok(performance.now() - at < 1_500);
    // The actor's session carries the run on, in the same browser.
    await rm(join(dir, '.aictors', '.live', 'stop'));
    await session.startRun({ checklist: 'shop', resume: true });
  }
  const log = await readFile(join(dir, '.aictors', 'runs', id, 'activity.jsonl'), 'utf8');
  assert.doesNotMatch(log, /bought|evaluate_check/);
  await session.close();
});

test('finish_run answers when measuring hangs, and when a file to compare with does', async (t) => {
  const dir = await project();
  const run = async (audit: Parameters<typeof fakeBrowser>[0]) => {
    const session = new LocalSession({ project: dir, auditTimeoutMs: 500, ...fakeBrowser(audit) });
    const id = runId(await session.startRun({ checklist: 'shop' }));
    const at = performance.now();
    const text = await session.finishRun({ summary: 'Looked.' });
    await session.close();
    return { id, text, ms: performance.now() - at };
  };
  const earlier = await run(async (url) => audited(url));
  // Pipes nobody writes to: reading one never ends.
  for (const name of ['activity.jsonl', 'audits.json']) {
    const file = join(dir, '.aictors', 'runs', earlier.id, name);
    await rm(file);
    try {
      execFileSync('mkfifo', [file]);
    } catch {
      return t.skip('No pipes on this system');
    }
  }
  const { text, ms } = await run(() => new Promise<never>(() => {}));
  assert.match(text, /^Run \S+ completed: [^]*Report: http/);
  assert.ok(ms < 4_000, `${ms} ms`);
});

test('a run measures 50 pages and no more', async () => {
  const dir = await project();
  const { launch, tried } = fakeBrowser(async (url) => audited(url));
  const session = new LocalSession({ project: dir, launch });
  const id = runId(await session.startRun({ checklist: 'shop' }));
  for (let i = 0; i < 55; i++) {
    await session.browserTool('navigate', { url: `${base}/p/${i}` });
  }
  await session.close();
  assert.equal(tried.length, 50);
  assert.equal((await audits(dir, id)).pages.length, 50);
});

test('nothing about a run changes when measuring is missing, fails or hangs', async () => {
  const drivers = {
    missing: undefined,
    throws: () => {
      throw new Error('no');
    },
    rejects: () => Promise.reject(new Error('no')),
    hangs: () => new Promise<never>(() => {}),
  };
  const auditTimeoutMs = 1_000;
  const outcomes = await Promise.all(
    Object.values(drivers).map(async (audit) => {
      const dir = await project();
      const session = new LocalSession({ project: dir, auditTimeoutMs, ...fakeBrowser(audit) });
      const id = runId(await session.startRun({ checklist: 'shop' }));
      const step = await session.browserTool('navigate', { url: `${base}/cart` });
      const finished = await session.finishRun({ summary: 'Looked.' });
      await session.close();
      assert.equal(await auditsText(dir, id), null);
      const log = await readFile(join(dir, '.aictors', 'runs', id, 'activity.jsonl'), 'utf8');
      const steps = log
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l) as { tool: string; text: string; ms?: number });
      // The wait for a hung audit is in no step's time.
      assert.ok(steps.every((l) => (l.ms ?? 0) < auditTimeoutMs));
      assert.match(finished, /^Run \S+ completed: /);
      return { step, steps: steps.map((l) => l.tool) };
    })
  );
  for (const outcome of outcomes) assert.deepEqual(outcome, outcomes[0]);
});

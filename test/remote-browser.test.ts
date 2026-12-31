/**
 * A run in a browser that is already running (AICTORS_BROWSER_URL): the address
 * is checked and never shown, and against a real headless Chrome with a DevTools
 * port the run keeps the rules it has in a Chrome of its own. The Chrome tests
 * are skipped, saying so, on a machine without it.
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { type AddressInfo, connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inspect } from 'node:util';

import { type BrowserContext, chromium } from 'playwright-core';

import { doctor } from '../src/doctor.ts';
import { connectError, remoteBrowser } from '../src/remote-browser.ts';
import { LocalSession } from '../src/run.ts';
import { fakeModel } from './helpers/fake-model.ts';
import { makeProject } from './helpers/project.ts';

const KEY = 'sk-remote-secret';
const CLI = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

const listen = async (server: Server) => {
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

let internal: Server;
let site: Server;
let base: string;
let chrome: BrowserContext | undefined;
/** The DevTools address of that Chrome, with a key in it as a hosted browser's has. */
let address = '';
const dirs: string[] = [];

before(async () => {
  internal = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Admin</title>SECRET-DATA');
  });
  const internalUrl = await listen(internal);
  site = createServer((req, res) => {
    if (req.url === '/away') return res.writeHead(302, { Location: internalUrl }).end();
    const signedIn = /session=kept/.test(req.headers.cookie ?? '') ? 'Signed in' : 'Signed out';
    const body =
      req.url === '/popup'
        ? '<h1>Order help</h1>'
        : `<h1>Mug Shop</h1><p>${signedIn}</p><a href="${internalUrl}">Staff admin</a>
           <a href="/popup" target="_blank">Order help in a new tab</a>
           <a href="/away" target="_blank">Partner site in a new tab</a>`;
    res.writeHead(200, { 'Content-Type': 'text/html' }).end(
      `<!doctype html><meta name="viewport" content="width=device-width"><title>Mug Shop</title>${body}
       <p id="size"></p><script>
         const show = () => { size.textContent = 'Width ' + innerWidth + ', touch ' + navigator.maxTouchPoints; };
         addEventListener('resize', show); show();
       </script>`
    );
  });
  base = await listen(site);

  const profile = await mkdtemp(join(tmpdir(), 'aictors-remote-'));
  dirs.push(profile);
  for (const channel of ['chrome', undefined]) {
    chrome ??= await chromium
      .launchPersistentContext(profile, {
        headless: true,
        args: ['--remote-debugging-port=0'],
        ...(channel ? { channel } : {}),
      })
      .catch(() => undefined);
  }
  if (!chrome) return;
  await chrome.addCookies([{ name: 'session', value: 'kept', url: base }]);
  const [port, path] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n');
  address = `ws://127.0.0.1:${port}${path}?signingKey=${KEY}`;
});

afterEach(() => {
  delete process.env.AICTORS_BROWSER_URL;
  delete process.env.AICTORS_BROWSER_TOKEN;
});

after(async () => {
  await chrome?.close();
  site?.close();
  internal?.close();
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

async function project(localBase: string | null) {
  const dir = await makeProject({
    '.aictors/aictors.json': JSON.stringify({ format: 'aictors/1', local_base_url: localBase }),
    '.aictors/actors/shopper.json': JSON.stringify({
      name: 'Shopper',
      description: 'New here',
      persist_login: true,
    }),
    '.aictors/checklists/shop.json': JSON.stringify({
      name: 'Shop',
      actor: 'shopper',
      url: 'https://shop.example.com/',
      instructions: 'Look around.',
      checks: [{ key: 'heading', description: 'The shop is named' }],
      browser_config: { preset: 'mobile' },
    }),
  });
  dirs.push(dir);
  return dir;
}

/** Everything a run wrote, as one string (pictures included, harmlessly). */
async function written(dir: string): Promise<string> {
  const files = await readdir(dir, { recursive: true, withFileTypes: true });
  const texts = files
    .filter((f) => f.isFile())
    .map((f) => readFile(join(f.parentPath, f.name), 'latin1'));
  return (await Promise.all(texts)).join('\n');
}

/** What a call threw, as a log would print it: the stack and any cause included. */
async function thrown(work: () => unknown): Promise<{ message: string; printed: string }> {
  try {
    await work();
  } catch (err) {
    return { message: (err as Error).message, printed: inspect(err, { depth: 9 }) };
  }
  return assert.fail('nothing was thrown');
}

test('the address is a secure one, unless the browser is on this computer', async () => {
  const at = (url: string) => remoteBrowser({ AICTORS_BROWSER_URL: url });
  for (const unset of ['', '  ']) assert.equal(at(unset), null);
  assert.deepEqual(at(` wss://me:${KEY}@connect.example.com/x?key=${KEY} `), {
    url: `wss://me:${KEY}@connect.example.com/x?key=${KEY}`,
    token: null,
    host: 'connect.example.com',
    loopback: false,
  });
  assert.equal(at('wss://connect.example.com:8443')?.host, 'connect.example.com:8443');
  for (const local of ['ws://127.0.0.1:9222/x', 'http://localhost:9222', 'ws://[::1]:9222']) {
    assert.equal(at(local)?.loopback, true, local);
  }
  for (const bad of [
    `ws://connect.example.com/?key=${KEY}`,
    `http://192.168.1.5:9222/?key=${KEY}`,
    `https://connect.example.com/?key=${KEY}`,
    `ws://127.0.0.1.example.com/?key=${KEY}`,
    `file:///tmp/${KEY}`,
    KEY,
  ]) {
    const { message, printed } = await thrown(() => at(bad));
    assert.match(message, /^AICTORS_BROWSER_URL .*wss:\/\//, bad);
    assert.doesNotMatch(printed, new RegExp(KEY));
  }
});

test('the token needs an address to go with', async () => {
  const both = { AICTORS_BROWSER_URL: 'wss://connect.example.com', AICTORS_BROWSER_TOKEN: KEY };
  assert.equal(remoteBrowser(both)?.token, KEY);
  const { message, printed } = await thrown(() => remoteBrowser({ AICTORS_BROWSER_TOKEN: KEY }));
  assert.match(message, /^AICTORS_BROWSER_TOKEN is set without AICTORS_BROWSER_URL/);
  assert.doesNotMatch(printed, new RegExp(KEY));
});

test('a failed connection says why, and nothing else Playwright said', () => {
  const url = `wss://connect.example.com/${KEY}?signingKey=${KEY}`;
  const cases: Array<[string, RegExp]> = [
    [`WebSocket error: ${url} 401 Unauthorized\nbad key ${KEY}`, /\(it answered 401\)/],
    [`Unexpected status 502 when connecting to ${url}.`, /\(it answered 502\)/],
    [`connect ECONNREFUSED ${url}`, /\(ECONNREFUSED\)/],
    [`Timeout 30000ms exceeded.\nCall log:\n  - <ws connecting> ${url}`, /did not answer in time/],
    [`Something new about ${url}`, /at connect\.example\.com\. Check/],
  ];
  for (const [message, expected] of cases) {
    const text = connectError('connect.example.com', new Error(message));
    assert.match(text, expected);
    assert.doesNotMatch(text, new RegExp(KEY));
  }
});

test('a hosted browser is not sent to an address only this computer has', async () => {
  process.env.AICTORS_BROWSER_URL = `wss://browser.invalid/?key=${KEY}`;
  const dir = await project(base);
  const session = new LocalSession({ project: dir });
  const { message, printed } = await thrown(() => session.startRun({ checklist: 'shop' }));
  assert.match(
    message,
    /^The remote browser at browser\.invalid cannot reach http:\/\/127\.0\.0\.1/
  );
  assert.match(message, /local_base_url/);
  assert.doesNotMatch(printed, new RegExp(KEY));
  assert.deepEqual(await readdir(join(dir, '.aictors', 'runs')).catch(() => []), []);
});

test('a browser that is not there is one clear error, with no run left behind', async () => {
  // A port that was free a moment ago.
  const gone = createServer();
  const { host } = new URL(await listen(gone));
  await new Promise((ok) => gone.close(ok));
  for (const scheme of ['ws', 'http']) {
    process.env.AICTORS_BROWSER_URL = `${scheme}://${host}/${KEY}?key=${KEY}`;
    const dir = await project(base);
    const session = new LocalSession({ project: dir });
    const { message, printed } = await thrown(() => session.startRun({ checklist: 'shop' }));
    assert.match(message, /^Could not connect to the remote browser at 127\.0\.0\.1:\d+ \(ECONN/);
    assert.doesNotMatch(printed, new RegExp(KEY));
    assert.doesNotMatch(await written(dir), new RegExp(KEY));
  }
});

test('doctor names the remote browser by its host', async () => {
  const dir = await project(null);
  process.env.AICTORS_BROWSER_URL = `wss://connect.example.com/?key=${KEY}`;
  const good = await doctor({ project: dir });
  assert.match(good.lines.join('\n'), /^ok {3}Remote browser at connect\.example\.com /m);
  process.env.AICTORS_BROWSER_URL = `ws://connect.example.com/?key=${KEY}`;
  const bad = await doctor({ project: dir });
  assert.equal(bad.ok, false);
  assert.match(bad.lines.join('\n'), /^FAIL AICTORS_BROWSER_URL needs wss/m);
  assert.doesNotMatch([...good.lines, ...bad.lines].join('\n'), new RegExp(KEY));
});

test('a run in a remote Chrome keeps every rule of a local one', { timeout: 60_000 }, async (t) => {
  if (!chrome) return t.skip('No Chrome on this machine');
  const home = await mkdtemp(join(tmpdir(), 'aictors-home-'));
  dirs.push(home);
  const realHome = process.env.HOME;
  process.env.HOME = home;
  process.env.AICTORS_BROWSER_URL = address;
  const dir = await project(base);
  const session = new LocalSession({ project: dir });
  const said: string[] = [];
  const use = async (name: string, input: Record<string, unknown> = {}) => {
    const { text } = await session.browserTool(name, input);
    said.push(text);
    return text;
  };
  const click = async (label: string) => {
    const page = await use('read_page', { filter: 'all' });
    const ref = page.match(new RegExp(`link "${label}"[^\\n]*?\\b(ref_\\d+)`))?.[1];
    assert.ok(ref, `${label} in ${page}`);
    return use('click', { ref });
  };
  try {
    said.push(await session.startRun({ checklist: 'shop' }));
    // The browser's own sign-in, at the checklist's size.
    const home1 = await use('get_page_text');
    assert.match(home1, /Signed in/);
    assert.match(home1, /Width 390, touch [1-9]/);

    // Another service on this computer: by address, by redirect and by link.
    const internalUrl = `http://127.0.0.1:${(internal.address() as AddressInfo).port}/`;
    assert.match(await use('navigate', { url: internalUrl }), /Navigation refused/);
    assert.match(await use('navigate', { url: `${base}/away` }), /Navigation refused/);
    assert.doesNotMatch(await use('get_page_text'), /SECRET-DATA/);
    await use('navigate', { url: base });
    assert.match(await click('Staff admin'), /Navigation refused/);

    // A new tab is followed, at the same size and under the same rules.
    await use('navigate', { url: base });
    await click('Order help in a new tab');
    const popup = await use('get_page_text');
    assert.match(popup, /Order help/);
    assert.match(popup, /Width 390/);
    await use('navigate', { url: base });
    await click('Partner site in a new tab');
    assert.doesNotMatch(await use('get_page_text'), /SECRET-DATA/);

    await use('navigate', { url: base });
    said.push(
      await session.evaluateCheck({
        check: 'heading',
        status: 'passed',
        evidence: 'It says Mug Shop.',
        locator: { text: 'Mug Shop' },
      })
    );
    const report = await session.finishRun({ summary: 'Fine.' });
    said.push(report);
    assert.match(report, /completed: passed/);
  } finally {
    await session.close();
    process.env.HOME = realHome;
  }
  // Only disconnected: the browser is still up, with its tabs.
  assert.ok(chrome.pages().some((p) => p.url() === `${base}/`));
  // persist_login asks for a kept profile, and a remote browser needs none.
  assert.deepEqual(await readdir(join(home, '.aictors', 'profiles')).catch(() => []), []);
  assert.doesNotMatch(`${said.join('\n')}\n${await written(dir)}`, new RegExp(`${KEY}|signingKey`));
  assert.doesNotMatch(await written(join(dir, '.aictors', 'runs')), /SECRET-DATA/);
});

test('a token goes in the Authorization header, and nowhere else', async (t) => {
  if (!chrome) return t.skip('No Chrome on this machine');
  // In front of Chrome, as a service is: no token, no browser.
  const sent: Array<string | undefined> = [];
  const target = new URL(address);
  const front = createServer();
  front.on('upgrade', (req, socket, head) => {
    sent.push(req.headers.authorization);
    if (req.headers.authorization !== `Bearer ${KEY}`) {
      return socket.end(
        `HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\nNot ${req.headers.authorization}`
      );
    }
    const upstream = connect(Number(target.port), target.hostname, () => {
      const headers = { ...req.headers, authorization: undefined, host: target.host };
      const lines = Object.entries(headers).flatMap(([k, v]) => (v ? [`${k}: ${v}`] : []));
      upstream.write(`GET ${target.pathname} HTTP/1.1\r\n${lines.join('\r\n')}\r\n\r\n`);
      upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    for (const s of [socket, upstream]) s.on('error', () => s.destroy());
  });
  const { host } = new URL(await listen(front));
  process.env.AICTORS_BROWSER_URL = `ws://${host}/devtools/browser`;
  const dir = await project(base);
  const session = new LocalSession({ project: dir });
  try {
    process.env.AICTORS_BROWSER_TOKEN = `wrong-${KEY}`;
    const refused = await thrown(() => session.startRun({ checklist: 'shop' }));
    assert.match(refused.message, /\(it answered 401\)/);

    process.env.AICTORS_BROWSER_TOKEN = KEY;
    const said = [refused.printed, await session.startRun({ checklist: 'shop' })];
    said.push((await session.browserTool('get_page_text', {})).text);
    assert.match(said.at(-1)!, /Signed in/);
    said.push(await session.finishRun({ summary: 'Looked.' }));
    said.push(...(await doctor({ project: dir })).lines);
    assert.deepEqual(sent, [`Bearer wrong-${KEY}`, `Bearer ${KEY}`]);
    assert.doesNotMatch(`${said.join('\n')}\n${await written(dir)}`, new RegExp(KEY));
  } finally {
    await session.close();
    front.closeAllConnections();
    front.close();
  }
});

test('aictors run uses it too, and a browser that goes away mid-run shows no key', async (t) => {
  if (!chrome) return t.skip('No Chrome on this machine');
  const dir = await project(base);
  const finish = { calls: [{ name: 'finish_run', arguments: { summary: 'Looked.' } }] };
  const model = await fakeModel([{ calls: [{ name: 'get_page_text', arguments: {} }] }, finish]);
  // HOME is the project, so this is ~/.aictors/credentials.json too.
  await writeFile(
    join(dir, '.aictors', 'credentials.json'),
    JSON.stringify({
      connection: { provider: 'openai', base_url: model.url, model: 'fake', api_key: 'k' },
    }),
    { mode: 0o600 }
  );
  const cli = await new Promise<string>((ok) =>
    execFile(
      process.execPath,
      [CLI, 'run', 'shop'],
      {
        env: {
          PATH: process.env.PATH,
          HOME: dir,
          AICTORS_PROJECT_DIR: dir,
          AICTORS_BROWSER_URL: address,
        },
      },
      (_err, stdout, stderr) => ok(stdout + stderr)
    )
  );
  await model.close();
  assert.match(cli, /completed: /);
  assert.match(JSON.stringify(model.requests), /Signed in/);

  process.env.AICTORS_BROWSER_URL = address;
  const session = new LocalSession({ project: dir });
  await session.startRun({ checklist: 'shop' });
  await chrome.close();
  chrome = undefined;
  const lost = await session.browserTool('navigate', { url: base }).then(
    (r) => r.text,
    (err: unknown) => inspect(err)
  );
  await session.close();
  const all = [cli, JSON.stringify(model.requests), lost, await written(dir)].join('\n');
  assert.doesNotMatch(all, new RegExp(`${KEY}|signingKey`));
});

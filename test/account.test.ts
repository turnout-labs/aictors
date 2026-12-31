/**
 * The optional account, against a local Backsaw that is as strict as the real
 * one: PKCE, codes and refresh tokens that work once, loopback redirects on any
 * port. Signing in from the CLI, from Studio's API and from its Settings page in
 * headless Chrome (skipped, saying so, with none), and everything that must not
 * sign in, must not sign out, and must never show a token.
 */

import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { createServer, request, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

import { createAccount, sendAccountPage } from '../src/account.ts';
import { withLock } from '../src/credentials-file.ts';
import { resolveConnection, saveConnection } from '../src/credentials.ts';
import { startStudio } from '../src/studio.ts';

const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
const ACCOUNT = new URL('../src/account.ts', import.meta.url).href;
const SECRETS_FILE = new URL('../src/credentials-file.ts', import.meta.url).href;
const CREDENTIALS = new URL('../src/credentials.ts', import.meta.url).href;

// ── The local Backsaw ───────────────────────────────────────────────────────
type Code = { client: string; redirect: string; challenge: string };
let server: Server;
let origin: string;
/** Every request it got, as `METHOD /path`. */
let seen: string[];
/** Every secret it issued or was sent: none may be seen anywhere else. */
let secrets: Set<string>;
let codes: Map<string, Code>;
let access: Set<string>;
let refresh: Set<string>;
let projects: string[];
/** The token endpoint answers this instead, as a proxy in the way would, or cuts the connection at 0. */
let broken: number | null;
let tokenDelay: number;

const issue = () => {
  const pair = [1, 2].map(() => `tok_${randomBytes(24).toString('base64url')}`);
  access.add(pair[0]!);
  refresh.add(pair[1]!);
  for (const t of pair) secrets.add(t);
  return {
    access_token: pair[0],
    refresh_token: pair[1],
    token_type: 'Bearer',
    expires_in: 3600,
    scope: 'tasks',
  };
};

/** The person approves (or not) on the consent page: where their browser goes next. */
function approve(address: string, allow = true): string {
  const q = new URL(address).searchParams;
  const redirect = new URL(q.get('redirect_uri')!);
  if (allow) {
    const code = `code_${randomBytes(16).toString('hex')}`;
    secrets.add(code);
    codes.set(code, {
      client: q.get('client_id')!,
      redirect: redirect.href,
      challenge: q.get('code_challenge')!,
    });
    redirect.searchParams.set('code', code);
  } else redirect.searchParams.set('error', 'access_denied');
  redirect.searchParams.set('state', q.get('state')!);
  redirect.searchParams.set('iss', origin);
  return redirect.href;
}

before(async () => {
  server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const url = new URL(req.url!, origin);
    seen.push(`${req.method} ${url.pathname}`);
    const json = (status: number, body: unknown) =>
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    const form = new URLSearchParams(raw);
    if (url.pathname === '/.well-known/oauth-authorization-server') {
      // By whichever name it was asked: `localhost` is another origin.
      const at = `http://${req.headers.host}`;
      return json(200, {
        issuer: at,
        authorization_endpoint: `${at}/oauth/authorize`,
        token_endpoint: `${at}/oauth/token`,
        registration_endpoint: `${at}/oauth/register`,
        revocation_endpoint: `${at}/oauth/revoke`,
      });
    }
    if (url.pathname === '/oauth/register') {
      const body = JSON.parse(raw);
      assert.equal(body.client_name, 'Aictors');
      assert.deepEqual(body.redirect_uris, ['http://127.0.0.1/callback']);
      const id = `client_${randomBytes(16).toString('hex')}`;
      secrets.add(id);
      return json(201, { client_id: id });
    }
    if (url.pathname === '/oauth/authorize') {
      const q = url.searchParams;
      const redirect = new URL(q.get('redirect_uri')!);
      redirect.port = '';
      const good =
        secrets.has(q.get('client_id')!) &&
        redirect.href === 'http://127.0.0.1/callback' &&
        q.get('response_type') === 'code' &&
        q.get('code_challenge_method') === 'S256' &&
        /^[\w-]{43}$/.test(q.get('code_challenge')!) &&
        q.get('resource') === `${origin}/mcp` &&
        q.get('scope') === 'tasks';
      res.writeHead(good ? 200 : 400, { 'Content-Type': 'text/html' });
      return res.end(
        good
          ? `<title>Backsaw</title><a href="${approve(url.href).replaceAll('&', '&amp;')}">Allow</a>`
          : 'This connection request is not valid.'
      );
    }
    if (url.pathname === '/oauth/token') {
      secrets.add(form.get('code_verifier') ?? 'none');
      if (tokenDelay) await new Promise((ok) => setTimeout(ok, tokenDelay));
      if (broken === 0) return req.socket.destroy();
      if (broken) {
        res.writeHead(broken, { 'Content-Type': 'text/html' });
        return res.end(`<h1>Blocked</h1>${form.get('refresh_token')}`);
      }
      if (form.get('grant_type') === 'refresh_token') {
        // Once only.
        if (!refresh.delete(form.get('refresh_token')!))
          return json(400, { error: 'invalid_grant' });
        return json(200, issue());
      }
      const code = codes.get(form.get('code')!);
      codes.delete(form.get('code')!);
      const challenge = createHash('sha256')
        .update(form.get('code_verifier') ?? '')
        .digest('base64url');
      const good =
        code &&
        code.client === form.get('client_id') &&
        code.redirect === form.get('redirect_uri') &&
        code.challenge === challenge &&
        projects.length > 0;
      return good ? json(200, issue()) : json(400, { error: 'invalid_grant' });
    }
    if (url.pathname === '/oauth/revoke') {
      refresh.delete(form.get('token')!);
      return json(200, {});
    }
    if (url.pathname === '/api/v1/projects') {
      const token = req.headers.authorization?.replace(/^Bearer /, '') ?? '';
      if (!access.has(token)) return json(401, { error: 'Sign in again.' });
      return json(200, { projects: projects.map((name) => ({ slug: 'x', name })) });
    }
    return json(404, {});
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

// ── Each test's own computer ────────────────────────────────────────────────
let home: string;
let closing: Array<() => unknown>;

beforeEach(async () => {
  seen = [];
  secrets = new Set();
  codes = new Map();
  access = new Set();
  refresh = new Set();
  projects = ['Mug Shop', 'Tea Shop'];
  broken = null;
  tokenDelay = 0;
  closing = [];
  home = await mkdtemp(join(tmpdir(), 'aictors-home-'));
  process.env.AICTORS_HOME = home;
  process.env.AICTORS_BACKSAW_URL = origin;
  delete process.env.ANTHROPIC_API_KEY;
});

afterEach(async () => {
  for (const close of closing) await close();
  await rm(home, { recursive: true, force: true });
});

const file = () => join(home, 'credentials.json');
const credentials = async () => JSON.parse(await readFile(file(), 'utf8'));
const count = (what: string) => seen.filter((s) => s === what).length;

function assertNoSecrets(text: string, where: string): void {
  for (const s of secrets) {
    if (s !== 'none') assert.ok(!text.includes(s), `${where} holds ${s.split('_')[0]}`);
  }
}

/** Sign in as the person would, and leave the account signed in. */
async function signedIn(options: Parameters<typeof createAccount>[0] = {}) {
  const account = createAccount(options);
  const flow = await account.signIn();
  assert.equal((await fetch(approve(flow.url))).status, 200);
  assert.deepEqual(await flow.done, { ok: true });
  return account;
}

/** Make the stored access token old enough to need a refresh. */
async function expire(): Promise<void> {
  const all = await credentials();
  all.backsaw.expires_at = Date.now() - 1000;
  await writeFile(file(), JSON.stringify(all), { mode: 0o600 });
}

const refused = (url: string) =>
  assert.rejects(fetch(url), (err: Error) => /ECONNREFUSED/.test(String(err.cause)), 'port closed');

/** One GET with a Host header of the test's choosing. */
const knock = (address: string, options: { host?: string; method?: string } = {}) =>
  new Promise<number>((ok, fail) => {
    const url = new URL(address);
    request(
      {
        host: '127.0.0.1',
        port: url.port,
        path: url.pathname + url.search,
        method: options.method ?? 'GET',
        headers: { Host: options.host ?? url.host },
      },
      (res) => {
        res.resume();
        ok(res.statusCode!);
      }
    )
      .on('error', fail)
      .end();
  });

type Run = { child: ChildProcess; out(): string; exit: Promise<number | null> };
function start(args: string[], env: Record<string, string> = {}, as: { uid?: number } = {}): Run {
  const child = spawn(process.execPath, args, {
    env: { ...process.env, AICTORS_HOME: home, AICTORS_BACKSAW_URL: origin, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    ...as,
  });
  closing.push(() => child.kill());
  let out = '';
  child.stdout!.on('data', (c) => (out += c));
  child.stderr!.on('data', (c) => (out += c));
  return { child, out: () => out, exit: new Promise((ok) => child.on('close', ok)) };
}
const cli = (...args: string[]) => start([CLI, ...args]);

async function until<T>(what: string, look: () => T | Promise<T>): Promise<NonNullable<T>> {
  for (let i = 0; i < 200; i++) {
    const found = await look();
    if (found) return found;
    await new Promise((ok) => setTimeout(ok, 50));
  }
  throw new Error(`Waited too long for ${what}`);
}

// ── Signing in ──────────────────────────────────────────────────────────────
test('the CLI signs in, says what it reaches, and signs out', async () => {
  await saveConnection({ provider: 'anthropic', model: 'claude-opus-5-5', api_key: 'sk-kept' });

  const before = cli('whoami');
  assert.equal(await before.exit, 1);
  assert.match(
    before.out(),
    /You are not signed in to Backsaw\.\nRuns on this computer do not need it/
  );
  assert.deepEqual(seen, [], 'nothing is asked of Backsaw while signed out');

  const login = cli('login', '--no-open');
  const address = await until('the address', () => login.out().match(/http:\S+authorize\S+/)?.[0]);
  assert.match(login.out(), /acts as you/);
  const consent = await (await fetch(address)).text();
  const back = consent.match(/href="([^"]+)"/)![1]!.replaceAll('&amp;', '&');
  const page = await fetch(back);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.match(
    page.headers.get('content-security-policy')!,
    /default-src 'none'.*frame-ancestors 'none'/
  );
  const html = await page.text();
  assert.match(html, /You are signed in<\/h1><p>Go back to Aictors/);
  assertNoSecrets(html, 'the callback page');
  assert.equal(await login.exit, 0, login.out());
  assert.match(
    login.out(),
    /Signed in to Backsaw \(\S+\)\.\nThis computer can reach:\n\n {2}Mug Shop\n {2}Tea Shop/
  );
  await refused(back);

  const stored = await credentials();
  assert.equal(stored.backsaw.origin, origin);
  assert.equal(stored.connection.api_key, 'sk-kept', 'the model connection is kept');
  assert.equal((await stat(file())).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(home), ['credentials.json'], 'no lock is left behind');

  const again = cli('login', '--no-open');
  assert.equal(await again.exit, 0);
  assert.match(again.out(), /already signed in[^]+Mug Shop[^]+aictors logout/);
  const who = cli('whoami');
  assert.equal(await who.exit, 0);
  assert.match(who.out(), /signed in to Backsaw[^]+Tea Shop/);

  const logout = cli('logout');
  assert.equal(await logout.exit, 0);
  assert.equal(logout.out(), 'Signed out of Backsaw.\n');
  assert.equal(refresh.size, 0, 'the refresh token was revoked');
  assert.equal((await credentials()).backsaw, undefined);
  assert.equal((await credentials()).connection.api_key, 'sk-kept');
  for (const run of [again, who, logout]) assertNoSecrets(run.out(), 'the terminal');
  const twice = cli('logout');
  await twice.exit;
  assert.equal(twice.out(), 'You were not signed in to Backsaw.\n');
});

test('stray requests and a wrong state are refused and do not end the sign-in', async () => {
  const account = createAccount();
  const flow = await account.signIn();
  const good = approve(flow.url);
  const at = new URL(good).origin;
  const wrong = new URL(good);
  wrong.searchParams.set('state', 'x'.repeat(43));
  assert.equal(await knock(wrong.href), 400, 'a wrong state');
  assert.equal(await knock(`${at}/callback`), 400, 'no state');
  assert.equal(await knock(`${at}/callback?error=access_denied`), 400, 'an error with no state');
  assert.equal(await knock(`${at}/favicon.ico`), 404);
  assert.equal(await knock(`${at}//`), 404);
  assert.equal(await knock(good, { host: 'evil.example' }), 403, 'a foreign Host');
  assert.equal(await knock(good, { method: 'POST' }), 405);
  assert.equal(count('POST /oauth/token'), 0, 'no code was sent on');
  assert.equal((await account.status()).pending, true);

  assert.equal(await knock(good), 200, 'and the real answer still works');
  assert.deepEqual(await flow.done, { ok: true });
  assert.deepEqual(await account.status(), {
    signed_in: true,
    pending: false,
    projects: ['Mug Shop', 'Tea Shop'],
    message: null,
  });
});

test('a second answer while the first is used is refused', async () => {
  tokenDelay = 200;
  const flow = await createAccount().signIn();
  const good = approve(flow.url);
  const first = knock(good);
  await until('the exchange', () => count('POST /oauth/token'));
  assert.equal(await knock(good), 409);
  assert.equal(await first, 200);
  assert.deepEqual(await flow.done, { ok: true });
  assert.equal(count('POST /oauth/token'), 1);
});

test('an answer from another issuer ends the sign-in, and its code is not used', async () => {
  const account = createAccount();
  const flow = await account.signIn();
  const mixed = new URL(approve(flow.url));
  mixed.searchParams.set('iss', 'https://evil.example');
  const page = await fetch(mixed);
  assert.equal(page.status, 400);
  assert.doesNotMatch(await page.text(), /evil/);
  const result = await flow.done;
  assert.ok(!result.ok && /did not come from Backsaw/.test(result.message));
  assert.equal(count('POST /oauth/token'), 0);
  assert.equal((await account.status()).signed_in, false);
  await refused(mixed.href);

  // Backsaw always names itself, so an answer that does not is not from it.
  const bare = await account.signIn();
  const unnamed = new URL(approve(bare.url));
  unnamed.searchParams.delete('iss');
  assert.equal(await knock(unnamed.href), 400);
  assert.match(JSON.stringify(await bare.done), /did not come from Backsaw/);
  assert.equal(count('POST /oauth/token'), 0);
});

test('not approving, and an account with no project, are explained', async () => {
  const account = createAccount();
  let flow = await account.signIn();
  await fetch(approve(flow.url, false));
  assert.deepEqual(await flow.done, {
    ok: false,
    message: 'The sign-in was cancelled in the browser, so nothing was connected.',
  });

  projects = [];
  flow = await account.signIn();
  const page = await (await fetch(approve(flow.url))).text();
  assert.match(page, /You are not signed in/);
  assert.match(
    page,
    /no project where you are an owner or operator: open Backsaw, create a project/
  );
  await flow.done;
  assert.match(
    (await account.status()).message!,
    /create a project or ask to join one, then sign in again/
  );
  await assert.rejects(stat(file()), { code: 'ENOENT' });
});

test('a sign-in ends by timing out, by Cancel and by a newer one, and its port closes', async () => {
  const quick = createAccount({ signInMs: 150 });
  const late = await quick.signIn();
  const result = await late.done;
  assert.ok(!result.ok && /not finished in time/.test(result.message));
  assert.match((await quick.status()).message!, /not finished in time/);
  await refused(approve(late.url));

  const account = createAccount();
  const first = await account.signIn();
  const second = await account.signIn();
  assert.equal((await first.done).ok, false);
  await refused(approve(first.url));
  assert.equal((await account.status()).pending, true);
  account.cancel();
  assert.equal((await second.done).ok, false);
  await refused(approve(second.url));
  assert.deepEqual(await account.status(), {
    signed_in: false,
    pending: false,
    projects: [],
    message: null,
  });
});

test('cancelling while the code is exchanged keeps nothing, and revokes what came back', async () => {
  tokenDelay = 200;
  const account = createAccount();
  const flow = await account.signIn();
  const page = fetch(approve(flow.url)).catch(() => {});
  await until('the exchange', () => count('POST /oauth/token'));
  flow.cancel();
  await page;
  await until('the revoke', () => count('POST /oauth/revoke'));
  await until('it to land', () => refresh.size === 0);
  assert.equal((await account.status()).signed_in, false);
});

test('only an https Backsaw is used, or one on this computer', async () => {
  const never: typeof fetch = () => assert.fail('a request was made');
  for (const address of [
    'http://backsaw.example',
    'ftp://x',
    'nonsense',
    'https://a:b@x.example',
  ]) {
    process.env.AICTORS_BACKSAW_URL = address;
    const account = createAccount({ fetch: never });
    await assert.rejects(account.signIn(), /must be an https:\/\/ address/);
    assert.match((await account.status()).message!, /must be an https:\/\/ address/);
  }
});

test('tokens go only to the origin that issued them, and no redirect is followed', async () => {
  await signedIn();
  process.env.AICTORS_BACKSAW_URL = 'https://other.example';
  const asked: string[] = [];
  const spy: typeof fetch = async (url, init) => {
    asked.push(String(url));
    assert.equal(init?.redirect, 'manual');
    assert.ok(init?.signal, 'every request can time out');
    return fetch(url, init);
  };
  const other = createAccount({ fetch: spy });
  assert.equal((await other.status()).signed_in, false);
  assert.deepEqual(asked, []);
  // Signing out still reaches the one that issued them.
  assert.equal(await other.signOut(), 'Signed out of Backsaw.');
  assert.deepEqual(asked, [
    `${origin}/.well-known/oauth-authorization-server`,
    `${origin}/oauth/revoke`,
  ]);
});

test('nothing is asked of Backsaw while signed out', async () => {
  const account = createAccount({ fetch: () => assert.fail('a request was made') });
  assert.equal((await account.status()).signed_in, false);
  assert.equal(await account.signOut(), 'You were not signed in to Backsaw.');
  assert.deepEqual(await readdir(home), []);
});

test('with Backsaw unreachable, starting a sign-in says so and holds no port', async () => {
  const account = createAccount({ fetch: () => Promise.reject(new Error('secret detail')) });
  await assert.rejects(account.signIn(), /^Error: Backsaw could not be reached/);
  const s = await account.status();
  assert.equal(s.pending, false);
  assert.match(s.message!, /could not be reached/);
});

test('a sign-in replaced or cancelled before it has a port leaves none open', async () => {
  const ports = () => process.getActiveResourcesInfo().filter((r) => r === 'TCPServerWrap').length;
  const open = ports();
  const account = createAccount();
  closing.push(() => account.cancel());
  // Whichever starts second takes the place of the other, at whatever point it had reached.
  const both = await Promise.allSettled([account.signIn(), account.signIn()]);
  assert.ok(both.some((b) => b.status === 'fulfilled'));
  await until('one port', () => ports() === open + 1);
  account.cancel();
  await until('the ports to close', () => ports() === open);
});

test('a sign-in that replaces another ends the earlier one, where it was made', async () => {
  // Two at once, as Studio and the CLI might.
  const [one, two] = [createAccount(), createAccount()];
  const [first, second] = [await one.signIn(), await two.signIn()];
  await fetch(approve(first.url));
  await first.done;
  await fetch(approve(second.url));
  await second.done;
  const { backsaw: account } = await credentials();
  assert.deepEqual([...refresh], [account.refresh_token], 'only the stored one is live');

  // The same server by another name is another Backsaw.
  const other = origin.replace('127.0.0.1', 'localhost');
  process.env.AICTORS_BACKSAW_URL = other;
  const asked: string[] = [];
  const elsewhere = createAccount({
    fetch: (url, init) => {
      asked.push(String(url));
      return fetch(url, init);
    },
  });
  const flow = await elsewhere.signIn();
  const back = new URL(approve(flow.url));
  back.searchParams.set('iss', other);
  await fetch(back);
  assert.deepEqual(await flow.done, { ok: true });
  assert.equal(asked.at(-1), `${origin}/oauth/revoke`);
  assert.deepEqual([...refresh], [(await credentials()).backsaw.refresh_token]);
});

test('a sign-in that cannot be saved is revoked, and leaves no token or path behind', async () => {
  // A folder where the file should be: every write to it fails.
  await mkdir(file());
  const flow = await createAccount().signIn();
  const page = await (await fetch(approve(flow.url))).text();
  assert.match(page, /Aictors could not save your sign-in on this computer/);
  assert.ok(!page.includes(home) && !/EISDIR|ENOTEMPTY|rename/.test(page), page);
  assert.equal((await flow.done).ok, false);
  assert.equal(refresh.size, 0, 'the new tokens were revoked');
  assert.deepEqual(await readdir(home), ['credentials.json'], 'no temporary file');
});

test('refreshed tokens that cannot be saved are revoked, and leave nothing behind', async () => {
  const account = await signedIn();
  await expire();
  tokenDelay = 200;
  const status = account.status();
  await until('the refresh', () => count('POST /oauth/token') === 2);
  await rm(file());
  await mkdir(file());
  const s = await status;
  assert.match(s.message!, /could not save your sign-in/);
  assert.ok(!JSON.stringify(s).includes(home));
  assertNoSecrets(JSON.stringify(s), 'the status');
  assert.equal(refresh.size, 0);
  assert.deepEqual(await readdir(home), ['credentials.json']);
});

test('the page in the sign-in tab escapes its text', () => {
  let html = '';
  const res = { writeHead: () => {}, end: (text: string) => (html = text) };
  sendAccountPage(res as unknown as ServerResponse, 400, '<b>&', `"'<script>`);
  assert.ok(html.includes('<h1>&#60;b&#62;&#38;</h1><p>&#34;&#39;&#60;script&#62;</p>'), html);
});

// ── Locks ───────────────────────────────────────────────────────────────────
const old = new Date(0);

test('a stale lock is taken by one process at a time, its .break file left over too', async () => {
  const rounds = 40;
  const root = await mkdtemp(join(tmpdir(), 'aictors-locks-'));
  closing.push(() => rm(root, { recursive: true, force: true }));
  for (let i = 0; i < rounds; i++) {
    await mkdir(join(root, `${i}`));
    for (const name of i % 2 ? ['x.lock'] : ['x.lock', 'x.lock.break']) {
      await writeFile(join(root, `${i}`, name), 'gone');
      await utimes(join(root, `${i}`, name), old, old);
    }
  }
  // Every process starts each round at the same moment. `inside` is there only
  // while one holds the lock, so a second holder finds it.
  const script = `
    import { closeSync, openSync, rmSync } from 'node:fs';
    const { withLock } = await import(${JSON.stringify(SECRETS_FILE)});
    const wait = (ms) => new Promise((ok) => setTimeout(ok, Math.max(0, ms)));
    let overlaps = 0;
    for (let i = 0; i < ${rounds}; i++) {
      await wait(${Date.now() + 1000} + i * 60 - Date.now());
      process.env.AICTORS_HOME = ${JSON.stringify(root)} + '/' + i;
      const inside = ${JSON.stringify(root)} + '/inside-' + i;
      await withLock('x', async () => {
        try {
          closeSync(openSync(inside, 'wx'));
        } catch {
          return overlaps++;
        }
        await wait(4);
        rmSync(inside);
      });
    }
    console.log(overlaps);`;
  const runs = [1, 2, 3, 4].map(() => start(['--input-type=module', '-e', script]));
  for (const run of runs) {
    assert.equal(await run.exit, 0, run.out());
    assert.equal(run.out().trim(), '0', 'two held it at once');
  }
  for (let i = 0; i < rounds; i++) assert.deepEqual(await readdir(join(root, `${i}`)), []);
});

test('a lock in use stays fresh, and only its own holder removes it', async () => {
  const lock = join(home, 'x.lock');
  await withLock('x', async () => {
    await utimes(lock, old, old);
    await until('a heartbeat', async () => Date.now() - (await stat(lock)).mtimeMs < 5_000);
    await writeFile(lock, 'another process');
  });
  assert.equal(await readFile(lock, 'utf8'), 'another process');
});

test('a stale lock in a folder that cannot be written fails at once, in words', async (t) => {
  if (process.platform === 'win32') return t.skip('No such permissions on Windows');
  await writeFile(join(home, 'credentials.lock'), 'gone');
  await utimes(join(home, 'credentials.lock'), old, old);
  await chmod(home, 0o555);
  closing.push(() => chmod(home, 0o755));
  const script = `
    const { saveConnection } = await import(${JSON.stringify(CREDENTIALS)});
    const from = Date.now();
    await saveConnection({ provider: 'anthropic', model: 'm' }).catch((e) => console.log(e.message));
    console.log(Date.now() - from < 2000 ? 'promptly' : 'late');`;
  // Root may write anywhere, so root runs this as nobody.
  const run = start(
    ['--input-type=module', '-e', script],
    {},
    process.getuid?.() ? {} : { uid: 65534 }
  );
  assert.equal(await run.exit, 0, run.out());
  assert.match(run.out(), /^Aictors could not save to .*Check that you can write[^]*promptly/);
});

// ── Refreshing ──────────────────────────────────────────────────────────────
test('one refresh serves every caller, in this process and across instances', async () => {
  const one = await signedIn();
  const two = createAccount();
  await expire();
  tokenDelay = 100;
  const all = await Promise.all([one, one, two, two, one].map((a) => a.status()));
  for (const s of all) assert.deepEqual(s.projects, ['Mug Shop', 'Tea Shop']);
  assert.equal(count('POST /oauth/token'), 2, 'the sign-in, then one refresh');
  assert.ok(refresh.has((await credentials()).backsaw.refresh_token), 'the live one is stored');
});

test('two processes refresh once between them', async () => {
  await signedIn();
  await expire();
  tokenDelay = 300;
  const script = `
    const { createAccount } = await import(${JSON.stringify(ACCOUNT)});
    console.log(JSON.stringify(await createAccount().status()));`;
  const runs = [1, 2, 3].map(() => start(['--input-type=module', '-e', script]));
  for (const run of runs) {
    assert.equal(await run.exit, 0, run.out());
    assert.equal(JSON.parse(run.out()).signed_in, true, run.out());
  }
  assert.equal(count('POST /oauth/token'), 2);
});

test('an access token refused early is refreshed once', async () => {
  const account = await signedIn();
  access.clear();
  assert.deepEqual((await account.status()).projects, ['Mug Shop', 'Tea Shop']);
  assert.equal(count('POST /oauth/token'), 2);
});

test('a lock left by a process that ended does not block a refresh', async () => {
  const account = await signedIn();
  await expire();
  for (const name of ['account.lock', 'credentials.lock']) {
    await writeFile(join(home, name), 'gone');
    await utimes(join(home, name), new Date(0), new Date(0));
  }
  assert.equal((await account.status()).signed_in, true);
  assert.deepEqual(await readdir(home), ['credentials.json']);
});

test('invalid_grant signs out; a network error, a server error or a proxy’s 4xx does not', async () => {
  const account = await signedIn();
  await saveConnection({ provider: 'anthropic', model: 'm', api_key: 'sk-kept' });
  await expire();
  // A 4xx is a refusal only when it says so: a proxy or a deploy answers with its own.
  for (const status of [0, 500, 503, 429, 400, 401, 403, 404, 407]) {
    broken = status;
    const s = await account.status();
    assert.equal(s.signed_in, true, `${status} keeps the sign-in`);
    assert.match(s.message!, /could not be reached to list your projects/);
    assertNoSecrets(JSON.stringify(s), `a ${status}`);
  }
  assert.ok((await credentials()).backsaw);
  broken = null;
  assert.equal((await account.status()).message, null, 'and it recovers');

  await expire();
  refresh.clear();
  const s = await account.status();
  assert.equal(s.signed_in, false);
  assert.match(s.message!, /sign-in has ended/);
  assertNoSecrets(JSON.stringify(s), 'a refusal');
  assert.equal((await credentials()).backsaw, undefined);
  assert.equal((await resolveConnection())?.apiKey, 'sk-kept');
});

test('signing out during a refresh stays signed out, and revokes the new tokens', async () => {
  const account = await signedIn();
  await expire();
  tokenDelay = 300;
  const status = account.status();
  await until('the refresh', () => count('POST /oauth/token') === 2);
  await account.signOut();
  assert.equal((await status).signed_in, false);
  assert.equal((await credentials()).backsaw, undefined);
  assert.equal(refresh.size, 0);
});

test('signing out offline still forgets, and says the connection may live on', async () => {
  await signedIn();
  const offline = createAccount({ fetch: () => Promise.reject(new Error('offline')) });
  assert.match(
    await offline.signOut(),
    /Signed out on this computer, but Backsaw could not be told/
  );
  assert.equal((await credentials()).backsaw, undefined);
});

test('saving the model connection and signing in at once keep each other', async () => {
  const account = createAccount();
  const flow = await account.signIn();
  await Promise.all([
    fetch(approve(flow.url)),
    ...Array.from({ length: 8 }, (_, i) =>
      saveConnection({ provider: 'anthropic', model: `m${i}`, api_key: 'sk-kept' })
    ),
  ]);
  assert.deepEqual(await flow.done, { ok: true });
  const all = await credentials();
  assert.ok(all.backsaw.refresh_token);
  assert.equal(all.connection.api_key, 'sk-kept');
});

// ── Studio ──────────────────────────────────────────────────────────────────
async function studio(port: number) {
  const project = await mkdtemp(join(tmpdir(), 'aictors-'));
  await mkdir(join(project, '.aictors'));
  await writeFile(join(project, '.aictors', 'aictors.json'), '{"format":"aictors/1"}');
  const app = await startStudio({ project, port });
  closing.push(async () => {
    await app.close();
    await rm(project, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${app.ui.port}`;
  const cookie = (await fetch(app.link(), { redirect: 'manual' })).headers
    .get('set-cookie')!
    .split(';')[0]!;
  /** Every body and header the page could read. */
  let replies = '';
  const api = async (path: string, body?: unknown) => {
    const res = await fetch(`${base}/api/studio${path}`, {
      method: body ? 'POST' : 'GET',
      redirect: 'manual',
      headers: {
        Cookie: cookie,
        ...(body ? { Origin: base, 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    replies += text;
    return { status: res.status, location: res.headers.get('location'), text };
  };
  return { app, project, base, api, replies: () => replies };
}

test('Studio signs in through its own tab, and no token reaches the page or the project', async () => {
  const { project, api, replies } = await studio(4860);
  assert.deepEqual(JSON.parse((await api('/account')).text), {
    signed_in: false,
    pending: false,
    projects: [],
    message: null,
  });
  await api('');
  assert.deepEqual(seen, [], 'opening Studio and Settings asks Backsaw nothing');

  // The tab's request may come first, and waits for the attempt it names.
  const attempt = randomUUID();
  const tab = api(`/account/open?attempt=${attempt}`);
  await new Promise((ok) => setTimeout(ok, 100));
  const started = await api('/account/sign-in', { attempt });
  assert.equal(JSON.parse(started.text).pending, true);
  const { status, location } = await tab;
  assert.equal(status, 302);
  assert.ok(location!.startsWith(`${origin}/oauth/authorize?`));
  secrets.add(new URL(location!).searchParams.get('state')!);
  assert.equal((await api('/account/open')).location, location, 'the tab can be opened again');

  await fetch(approve(location!));
  const s = await until('the sign-in', async () => {
    const now = JSON.parse((await api('/account')).text);
    return now.signed_in && now;
  });
  assert.deepEqual(Object.keys(s).sort(), ['message', 'pending', 'projects', 'signed_in']);
  assert.deepEqual(s.projects, ['Mug Shop', 'Tea Shop']);
  assert.equal((await api('/account/open')).status, 409, 'nothing to open any more');
  const twice = await api('/account/sign-in', { attempt: randomUUID() });
  assert.equal(twice.status, 400);
  assert.match(twice.text, /already signed in/);

  // Saved from the page while signed in, and the account is still there.
  await api('/connection', { provider: 'anthropic', model: 'm', api_key: 'sk-page' });
  assert.ok((await credentials()).backsaw);

  const { backsaw: account } = await credentials();
  for (const s of [account.access_token, account.refresh_token, account.client_id]) secrets.add(s);
  for (const entry of await readdir(project, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    assertNoSecrets(await readFile(join(entry.parentPath, entry.name), 'utf8'), entry.name);
  }
  const out = JSON.parse((await api('/account/sign-out', {})).text);
  assert.equal(out.signed_in, false);
  assert.equal(refresh.size, 0);
  assertNoSecrets(replies(), 'a reply to the page');
});

test('Studio cancels a sign-in, and closing Studio ends one', async () => {
  const { api, app } = await studio(4870);
  assert.equal((await api('/account/sign-in', {})).status, 400);
  const attempt = randomUUID();
  await api('/account/sign-in', { attempt });
  const first = (await api('/account/open')).location!;
  assert.equal(JSON.parse((await api('/account/cancel', {})).text).pending, false);
  assert.equal((await api(`/account/open?attempt=${attempt}`)).status, 409);
  await refused(approve(first));
  await api('/account/sign-in', { attempt: randomUUID() });
  const second = (await api('/account/open')).location!;
  await app.close();
  await refused(approve(second));
  closing = [];
});

test('Settings: sign in, cancel, the projects, sign out', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => null);
  if (!browser) return t.skip('No Chrome on this machine');
  closing.push(() => browser.close());
  const { app, base } = await studio(4880);
  projects = ['Mug Shop', '<img src=x onerror=alert(1)>', 'A project with a long name '.repeat(6)];
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let bodies = '';
  page.on('response', async (res) => {
    if (res.url().includes('/api/')) bodies += await res.text().catch(() => '');
  });
  const shots = process.env.AICTORS_E2E_ACCOUNT_SHOTS;
  const shoot = async (name: string) => {
    if (!shots) return;
    await mkdir(shots, { recursive: true });
    for (const width of [1280, 390]) {
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        await page.waitForTimeout(250);
        await section.scrollIntoViewIfNeeded();
        await page.screenshot({ path: join(shots, `${name}-${width}-${colorScheme}.png`) });
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  };
  await page.goto(app.link('/settings'));
  const section = page.locator('section', {
    has: page.getByRole('heading', { name: 'Account', exact: true }),
  });
  const link = section.getByRole('link', { name: 'Sign in with Backsaw' });
  await link.waitFor();
  assert.ok(await section.getByText('Not signed in').isVisible());
  assert.ok(await section.getByText(/do not need an account/).isVisible());
  assert.ok(await section.getByText(/The connection acts as you/).isVisible());
  assert.deepEqual(seen, []);
  await shoot('signed-out');

  // By keyboard: the tab opens, the focus stays in the section, Cancel ends it.
  await link.focus();
  let [tab] = await Promise.all([context.waitForEvent('page'), page.keyboard.press('Enter')]);
  await tab!.getByRole('link', { name: 'Allow' }).waitFor();
  assert.equal(await tab!.evaluate('window.opener'), null);
  assert.equal(await tab!.evaluate('document.referrer'), '');
  await section.getByText('Waiting for you').waitFor();
  assert.equal(await page.evaluate('document.activeElement.textContent'), 'Cancel');
  await shoot('waiting');
  await page.bringToFront();
  await section.getByRole('button', { name: 'Cancel' }).focus();
  await page.keyboard.press('Enter');
  await link.waitFor();
  await tab!.close();

  // Not approved: said in words, and it can be tried again.
  [tab] = await Promise.all([context.waitForEvent('page'), link.click()]);
  await tab!.getByRole('link', { name: 'Allow' }).waitFor();
  await tab!.goto(approve(tab!.url(), false)).catch(() => {});
  await tab!.getByRole('heading', { name: 'You are not signed in' }).waitFor();
  await tab!.close();
  await section.getByText(/was cancelled in the browser/).waitFor();
  await shoot('not-approved');

  [tab] = await Promise.all([context.waitForEvent('page'), link.click()]);
  await tab!.getByRole('link', { name: 'Allow' }).click();
  await tab!.getByRole('heading', { name: 'You are signed in' }).waitFor();
  if (shots) await tab!.screenshot({ path: join(shots, 'callback.png') });
  await section.getByText('Signed in', { exact: true }).waitFor();
  const names = section.getByRole('list').getByRole('listitem');
  assert.deepEqual(
    await names.allTextContents(),
    projects.map((p) => p.trim())
  );
  assert.equal(await section.locator('img').count(), 0, 'a name is text, never markup');
  await page.waitForFunction(`document.getElementById('status').textContent === 'Signed in'`);
  await shoot('signed-in');
  await page.setViewportSize({ width: 390, height: 900 });
  assert.ok(
    await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'),
    'nothing overflows at 390px'
  );

  const { backsaw: account } = await credentials();
  for (const s of [account.access_token, account.refresh_token, account.client_id]) secrets.add(s);
  assertNoSecrets(bodies + (await page.content()), 'the Studio page');
  assert.equal(new URL(page.url()).origin, base);

  await section.getByRole('button', { name: 'Sign out' }).click();
  await link.waitFor();
  assert.equal((await credentials()).backsaw, undefined);
  assert.deepEqual(errors, []);
});

// The person's Aictors account, which is their Backsaw account: signing in here
// is OAuth with Backsaw (https://backsaw.app/auth.md), as a public client with
// PKCE and a loopback redirect (RFC 8252). It is optional: nothing asks for it,
// and nothing here runs until the person signs in or looks at their account.
//
// The tokens stay in ~/.aictors/credentials.json (credentials-file.ts), beside
// the address that issued them, and are sent only there. No token, code,
// verifier or client id goes to the Studio page, the project, a log or an error
// message: every message below is written here, never copied from a reply. Only
// studio.ts and cli.ts import this module; the MCP server never does
// (test/no-model.test.ts).

import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';

import {
  readCredentials,
  updateCredentials,
  withLock,
  type Credentials,
} from './credentials-file.ts';

const BACKSAW = 'https://backsaw.app';
const SCOPE = 'tasks';
const CALLBACK = '/callback';
/** How long the person has to sign in and approve. */
const SIGN_IN_MS = 5 * 60_000;
/** Shorter than a lock lasts (credentials-file.ts): a refresh is one request under one. */
const REQUEST_MS = 10_000;
/** An access token this close to its end is refreshed first. */
const LEEWAY_MS = 60_000;

const TIMED_OUT =
  'The sign-in was not finished in time. If Backsaw said you need a project, create one there or ask to join one, then sign in again.';
const NO_PROJECT =
  'Backsaw did not finish the sign-in. The usual reason is an account with no project where you are an owner or operator: open Backsaw, create a project or ask to join one, then sign in again.';
const NOT_APPROVED = 'The sign-in was not approved, so nothing was connected.';
const WRONG_ISSUER = 'The answer did not come from Backsaw, so it was not used. Sign in again.';
const ENDED = 'Your Backsaw sign-in has ended. Sign in again to reach your projects.';
const UNREACHABLE = 'Backsaw could not be reached. Check your internet connection, then try again.';
const UNREACHABLE_PROJECTS =
  'You are signed in, but Backsaw could not be reached to list your projects. Try again in a moment.';
const CANCELLED = 'The sign-in was cancelled.';
const NOT_LISTENING = 'Aictors could not open a port on this computer for the sign-in.';
const NOT_SAVED =
  'Aictors could not save your sign-in on this computer. Check that you can write to the .aictors folder in your home folder and that the disk is not full, then sign in again.';
const UNFINISHED = 'Something went wrong and the sign-in was not finished. Sign in again.';
const NOT_REVOKED =
  'You are signed out on this computer, but Backsaw could not be told. To end the connection there too, remove Aictors in your Backsaw settings.';

/** An error whose message is ours, so it may be shown. */
class Told extends Error {}

/** Backsaw did not answer, or not usefully: it says nothing about the sign-in. */
class Unreachable extends Told {
  constructor() {
    super(UNREACHABLE);
  }
}

const AccountSchema = z.object({
  /** The origin that issued the tokens, and the only one they are sent to. */
  issuer: z.string(),
  client_id: z.string().min(1),
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  /** Milliseconds since 1970. */
  expires_at: z.number(),
});
type StoredAccount = z.infer<typeof AccountSchema>;

const TokenReply = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  token_type: z.string().regex(/^bearer$/i),
  expires_in: z.number().positive().default(3600),
});
/** The only answers that end a sign-in (RFC 6749, 5.2): a proxy's 403 page is not one. */
const Refusal = z.object({ error: z.enum(['invalid_grant', 'invalid_client']) });
const ProjectsReply = z.object({ projects: z.array(z.object({ name: z.string() })) });

/** What the Studio page and the CLI may know. */
export type AccountStatus = {
  signed_in: boolean;
  pending: boolean;
  projects: string[];
  message: string | null;
};

export type SignInResult = { ok: true } | { ok: false; message: string };
export type SignIn = {
  /** The page to open. For the person's browser only: never the Studio page or a log. */
  url: string;
  /** Resolves once, after the loopback port has closed. Never rejects. */
  done: Promise<SignInResult>;
  cancel(): void;
};

type Flow = {
  attempt: string;
  ended: boolean;
  url: Promise<string>;
  /** `quietly` when the person knows why: they cancelled, or started another. */
  end(result: SignInResult, quietly?: boolean): void;
};

/** An address tokens may be sent to: https, or http on this computer for testing. */
function originOf(address: string): string | null {
  const url = URL.parse(address);
  if (!url || url.username || url.password) return null;
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return url.protocol === 'https:' || (url.protocol === 'http:' && loopback) ? url.origin : null;
}

function issuerOrigin(): string {
  const origin = originOf(process.env.AICTORS_BACKSAW_URL || BACKSAW);
  if (!origin) throw new Error('AICTORS_BACKSAW_URL must be an https address.');
  return origin;
}

const secret = () => randomBytes(32).toString('base64url');
const digest = (text: string) => createHash('sha256').update(text).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

const PAGE_STYLE =
  ':root{color-scheme:light dark}body{margin:0;padding:15vh 1.5rem;font:400 1rem/1.5 "Funnel Sans",system-ui,sans-serif}main{max-width:32rem;margin:auto}h1{margin:0 0 .5rem;font:400 1.875rem/1.1 "Funnel Display",system-ui,sans-serif;letter-spacing:-.03em}p{margin:0}';
const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': `default-src 'none'; style-src 'sha256-${digest(PAGE_STYLE).toString('base64')}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
};

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The page left in the sign-in tab. Both texts are ours, never from the address, and escaped. */
export function sendAccountPage(
  res: ServerResponse,
  status: number,
  title: string,
  text: string
): void {
  res.writeHead(status, { ...PAGE_HEADERS, Connection: 'close' });
  res.end(
    `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(title)}</title><style>${PAGE_STYLE}</style></head><body><main><h1>${escape(title)}</h1><p>${escape(text)}</p></main></body></html>`
  );
}

/** A name for a page or a terminal: no control or direction-changing characters. */
const plain = (name: string) =>
  name
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ')
    .trim()
    .slice(0, 200);

export function createAccount(options: { fetch?: typeof fetch; signInMs?: number } = {}) {
  let flow: Flow | null = null;
  /** The last attempt that ended, so its tab is answered at once. */
  let endedAttempt: string | null = null;
  /** Why there is no sign-in, until the next one starts. */
  let message: string | null = null;
  let refreshing: Promise<StoredAccount | null> | undefined;

  /** One request, never redirected: a token must not follow one elsewhere. */
  async function call(url: string, init: RequestInit): Promise<{ status: number; body: unknown }> {
    let status: number;
    let text: string;
    try {
      const res = await (options.fetch ?? fetch)(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_MS),
      });
      status = res.status;
      text = await res.text();
    } catch {
      throw new Unreachable();
    }
    // Busy, slow or broken is not an answer about the sign-in.
    if (status < 200 || status >= 500 || [408, 425, 429].includes(status)) throw new Unreachable();
    try {
      return { status, body: JSON.parse(text) };
    } catch {
      return { status, body: null };
    }
  }

  const form = (url: string, fields: Record<string, string>) =>
    call(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams(fields).toString(),
    });

  /** New tokens for a code or a refresh token, or null when Backsaw refuses. */
  async function tokens(
    issuer: string,
    clientId: string,
    fields: Record<string, string>
  ): Promise<StoredAccount | null> {
    const reply = await form(`${issuer}/oauth/token`, { ...fields, client_id: clientId });
    if (reply.status >= 400 && Refusal.safeParse(reply.body).success) return null;
    const parsed = TokenReply.safeParse(reply.body);
    if (reply.status >= 400 || !parsed.success) throw new Unreachable();
    return {
      issuer,
      client_id: clientId,
      access_token: parsed.data.access_token,
      refresh_token: parsed.data.refresh_token,
      expires_at: Date.now() + parsed.data.expires_in * 1000,
    };
  }

  /** Whether Backsaw was told. The refresh token takes its access tokens with it. */
  async function revoke(account: StoredAccount): Promise<boolean> {
    // The file may have been edited: a token still goes only where one may.
    if (originOf(account.issuer) !== account.issuer) return false;
    try {
      const reply = await form(`${account.issuer}/oauth/revoke`, {
        token: account.refresh_token,
        token_type_hint: 'refresh_token',
        client_id: account.client_id,
      });
      return reply.status < 400;
    } catch {
      return false;
    }
  }

  const parse = (stored: unknown): StoredAccount | null => {
    const parsed = AccountSchema.safeParse(stored);
    return parsed.success ? parsed.data : null;
  };

  const withoutAccount = ({ account: _account, ...rest }: Credentials): Credentials => rest;

  /** The stored sign-in, if it is with the Backsaw this process talks to. */
  async function stored(): Promise<StoredAccount | null> {
    const account = parse((await readCredentials()).account);
    return account && account.issuer === issuerOrigin() ? account : null;
  }

  /**
   * A refresh token works once, and Studio and the CLI share it. So one refresh
   * at a time on this computer: whoever waits finds the new tokens in the file.
   */
  async function refresh(stale: string): Promise<StoredAccount | null> {
    let next: StoredAccount | null = null as StoredAccount | null;
    let now: StoredAccount | null = null;
    try {
      now = await withLock('account', async () => {
        const account = await stored();
        if (!account || account.access_token !== stale) return account;
        next = await tokens(account.issuer, account.client_id, {
          grant_type: 'refresh_token',
          refresh_token: account.refresh_token,
        });
        // Written only over the sign-in that was refreshed: meanwhile the person
        // may have signed out, or in again.
        const after = await updateCredentials((all) => {
          if (parse(all.account)?.refresh_token !== account.refresh_token) return all;
          if (next) return { ...all, account: next };
          message = ENDED;
          return withoutAccount(all);
        });
        return parse(after.account);
      });
    } catch (err) {
      throw err instanceof Told ? err : new Told(NOT_SAVED, { cause: err });
    } finally {
      // New tokens that were not kept must not live on at Backsaw.
      if (next && now?.refresh_token !== next.refresh_token) await revoke(next);
    }
    return now;
  }

  /** A sign-in whose access token should work. `refused` is one that did not. */
  async function fresh(refused?: string): Promise<StoredAccount | null> {
    const account = await stored();
    if (!account) return null;
    if (account.access_token !== refused && account.expires_at - Date.now() > LEEWAY_MS) {
      return account;
    }
    return (refreshing ??= refresh(account.access_token).finally(() => {
      refreshing = undefined;
    }));
  }

  /** The names of the projects the sign-in reaches, or null when there is none. */
  async function projects(): Promise<string[] | null> {
    const list = (account: StoredAccount) =>
      call(`${account.issuer}/api/v1/projects`, {
        headers: { Authorization: `Bearer ${account.access_token}`, Accept: 'application/json' },
      });
    let account = await fresh();
    if (!account) return null;
    let reply = await list(account);
    if (reply.status === 401) {
      account = await fresh(account.access_token);
      if (!account) return null;
      reply = await list(account);
    }
    const parsed = ProjectsReply.safeParse(reply.body);
    if (reply.status >= 400 || !parsed.success) throw new Unreachable();
    return parsed.data.projects.map((p) => plain(p.name)).filter(Boolean);
  }

  async function status(): Promise<AccountStatus> {
    const none = { signed_in: false, pending: false, projects: [] };
    if (flow) return { ...none, pending: true, message: null };
    try {
      issuerOrigin();
    } catch (err) {
      return { ...none, message: (err as Error).message };
    }
    let names: string[] | null;
    try {
      names = await projects();
    } catch (err) {
      const why = err instanceof Told && !(err instanceof Unreachable) ? err.message : null;
      return { ...none, signed_in: true, message: why ?? UNREACHABLE_PROJECTS };
    }
    if (!names) return { ...none, message };
    return { signed_in: true, pending: false, projects: names, message: null };
  }

  /** Listen on loopback, register, and say which page to open. */
  async function open(current: Flow, issuer: string, serve: (server: Server) => void) {
    const state = secret();
    const verifier = secret();
    let clientId = '';
    let redirect = '';
    let hosts: string[] = [];
    let answered = false;

    /** The result of a callback that carries this sign-in's state. */
    async function finish(query: URLSearchParams): Promise<SignInResult> {
      // Which server answered (RFC 9207): Backsaw always says, and a code from
      // another must not be sent on.
      if (query.get('iss') !== issuer) return { ok: false, message: WRONG_ISSUER };
      const code = query.get('code');
      if (query.has('error') || !code) return { ok: false, message: NOT_APPROVED };
      const account = await tokens(issuer, clientId, {
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirect,
        code_verifier: verifier,
      });
      if (!account) return { ok: false, message: NO_PROJECT };
      let kept = false;
      let replaced: StoredAccount | null = null as StoredAccount | null;
      try {
        await updateCredentials((all) => {
          // Cancelled while the code was being exchanged: keep nothing.
          kept = !current.ended;
          replaced = parse(all.account);
          return kept ? { ...all, account } : all;
        });
      } catch {
        await revoke(account);
        return { ok: false, message: NOT_SAVED };
      }
      if (!kept) {
        await revoke(account);
        return { ok: false, message: CANCELLED };
      }
      // A sign-in with another Backsaw, or one made meanwhile (the CLI beside
      // Studio): nothing here can reach it any more, so end it where it was made.
      if (replaced) await revoke(replaced);
      return { ok: true };
    }

    async function answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
      const refuse = (code: number) =>
        sendAccountPage(
          res,
          code,
          'Nothing to see here',
          'This is not the sign-in Aictors is waiting for.'
        );
      if (!hosts.includes(req.headers.host ?? '')) return refuse(403);
      if (req.method !== 'GET') return refuse(405);
      const url = URL.parse(req.url ?? '', `http://${req.headers.host}`);
      if (url?.pathname !== CALLBACK) return refuse(404);
      // Anything can reach a loopback port. Without the state it is not Backsaw's
      // answer, and it does not end the sign-in.
      if (!same(url.searchParams.get('state') ?? '', state)) return refuse(400);
      if (answered || current.ended) return refuse(409);
      answered = true;
      const result = await finish(url.searchParams).catch((err: unknown): SignInResult => ({
        ok: false,
        message: err instanceof Told ? err.message : UNFINISHED,
      }));
      // The port closes when the page has been sent, or its tab has gone.
      res.on('close', () => current.end(result));
      if (res.destroyed) current.end(result);
      if (result.ok) {
        sendAccountPage(
          res,
          200,
          'You are signed in',
          'Go back to Aictors. You can close this tab.'
        );
      } else {
        sendAccountPage(res, 400, 'You are not signed in', `${result.message} Go back to Aictors.`);
      }
    }

    const server = createServer((req, res) => {
      void answer(req, res).catch(() => res.destroy());
    });
    serve(server);
    await new Promise<void>((ok, fail) => {
      server.once('error', fail);
      server.listen(0, '127.0.0.1', ok);
    });
    // Cancelled or replaced before there was a port to close.
    if (current.ended) {
      server.close();
      throw new Told(CANCELLED);
    }
    const port = (server.address() as AddressInfo).port;
    hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    redirect = `http://127.0.0.1:${port}${CALLBACK}`;

    // Registered without the port, which differs each time (RFC 8252, 7.3).
    const reply = await call(`${issuer}/oauth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_name: 'Aictors',
        redirect_uris: [`http://127.0.0.1${CALLBACK}`],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      }),
    });
    const client = z.object({ client_id: z.string().min(1) }).safeParse(reply.body);
    if (reply.status >= 400 || !client.success) throw new Unreachable();
    clientId = client.data.client_id;

    return `${issuer}/oauth/authorize?${new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirect,
      state,
      code_challenge: digest(verifier).toString('base64url'),
      code_challenge_method: 'S256',
      resource: `${issuer}/mcp`,
      scope: SCOPE,
    })}`;
  }

  /** Start signing in. One at a time: a new one takes the place of the last. */
  async function signIn(attempt: string = randomUUID()): Promise<SignIn> {
    const issuer = issuerOrigin();
    if (await stored()) {
      endedAttempt = attempt;
      throw new Error('You are already signed in. Sign out first to use another account.');
    }
    flow?.end({ ok: false, message: 'Another sign-in took its place.' }, true);
    message = null;

    let settle: (result: SignInResult) => void = () => {};
    const done = new Promise<SignInResult>((ok) => (settle = ok));
    let server: Server | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const current: Flow = {
      attempt,
      ended: false,
      url: Promise.resolve(''),
      end(result, quietly) {
        if (current.ended) return;
        current.ended = true;
        clearTimeout(timer);
        endedAttempt = attempt;
        if (flow === current) flow = null;
        message = result.ok || quietly ? null : result.message;
        if (!server?.listening) return settle(result);
        server.close(() => settle(result));
        server.closeAllConnections();
      },
    };
    flow = current;
    current.url = open(current, issuer, (s) => (server = s));
    try {
      const url = await current.url;
      // Cancelled or replaced while Backsaw was answering.
      if (current.ended) throw new Told(CANCELLED);
      timer = setTimeout(
        () => current.end({ ok: false, message: TIMED_OUT }),
        options.signInMs ?? SIGN_IN_MS
      );
      return { url, done, cancel: () => current.end({ ok: false, message: CANCELLED }, true) };
    } catch (err) {
      const why =
        current.ended || err instanceof Unreachable ? (err as Error).message : NOT_LISTENING;
      current.end({ ok: false, message: why });
      throw new Error(why, { cause: err });
    }
  }

  /** Give up on the sign-in in progress, if there is one. */
  function cancel(): void {
    flow?.end({ ok: false, message: CANCELLED }, true);
    message = null;
  }

  /**
   * The page a sign-in tab goes to. The tab is opened by the click itself, so
   * its request may arrive before the one that starts the attempt it names, and
   * waits for that. With no attempt named, the sign-in in progress.
   */
  async function address(attempt: string | null): Promise<string | null> {
    const giveUp = Date.now() + 5_000;
    while (attempt && flow?.attempt !== attempt) {
      if (endedAttempt === attempt || Date.now() > giveUp) return null;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    const current = flow;
    const url = await current?.url.catch(() => null);
    return url && !current?.ended ? url : null;
  }

  /**
   * Forget the sign-in here first, then tell Backsaw. Resolves to whether there
   * was one, and a message when Backsaw could not be told.
   */
  async function signOut(): Promise<{ was: boolean; message: string | null }> {
    cancel();
    const before = (await readCredentials()).account;
    let account = parse(before);
    if (before !== undefined) {
      try {
        await updateCredentials((all) => {
          account = parse(all.account);
          return withoutAccount(all);
        });
      } catch (err) {
        // It cannot be forgotten here, so at least end it there.
        if (account) await revoke(account);
        throw err;
      }
    }
    if (account && !(await revoke(account))) message = NOT_REVOKED;
    return { was: account !== null, message };
  }

  return { status, signIn, cancel, address, signOut };
}

export type Account = ReturnType<typeof createAccount>;

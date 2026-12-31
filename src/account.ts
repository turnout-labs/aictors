// The person's Aictors account, which is their Backsaw account: signing in here
// is OAuth with Backsaw (https://backsaw.app/auth.md), as a public client with
// PKCE and a loopback redirect (RFC 8252). Studio's Settings, `aictors login`
// and `aictors run --cloud` share the one sign-in. It is optional: nothing else
// asks for it, and nothing here runs until the person signs in or uses it.
//
// The tokens stay in ~/.aictors/credentials.json (credentials-file.ts), beside
// the address that issued them, and are sent only there. This is the one module
// that knows them: a request made with one (backsaw.ts) is handed it. No token,
// code, verifier or client id goes to the Studio page, the project, a log or an
// error message: every message below is written here, never copied from a reply.
// Only studio.ts and cli.ts import this module; the MCP server never does
// (test/no-model.test.ts).

import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';

import {
  Backsaw,
  BacksawError,
  jsonOf,
  plain,
  send,
  SignInNeeded,
  type Answer,
} from './backsaw.ts';
import {
  readCredentials,
  updateCredentials,
  withLock,
  type Credentials,
} from './credentials-file.ts';

const BACKSAW = 'https://backsaw.app';
/** Another address for the service, for development (CONTRIBUTING.md). */
export const BACKSAW_URL_ENV = 'AICTORS_BACKSAW_URL';
const SCOPE = 'tasks';
const CALLBACK = '/callback';
/** How long the person has to sign in and approve. */
const SIGN_IN_MS = 5 * 60_000;
const REQUEST_MS = 10_000;
/** An access token this close to its end is refreshed first. */
const LEEWAY_MS = 60_000;

const TIMED_OUT =
  'The sign-in was not finished in time. If Backsaw said you need a project, create one there or ask to join one, then sign in again.';
const NO_PROJECT =
  'Backsaw did not finish the sign-in. The usual reason is an account with no project where you are an owner or operator: open Backsaw, create a project or ask to join one, then sign in again.';
const NOT_APPROVED = 'The sign-in was cancelled in the browser, so nothing was connected.';
const WRONG_ISSUER =
  'Backsaw did not finish the sign-in: the answer did not come from Backsaw, so it was not used. Sign in again.';
const ANOTHER_SITE = 'Backsaw named a sign-in address on another site, so it was not used.';
const ENDED = 'Your Backsaw sign-in has ended. Sign in again to reach your projects.';
const UNREACHABLE =
  'Backsaw could not be reached, or did not answer as expected. Check your internet connection, then try again.';
const NOT_RENEWED = 'Backsaw could not renew your sign-in. Try again in a moment.';
const UNREACHABLE_PROJECTS =
  'You are signed in, but Backsaw could not be reached to list your projects. Try again in a moment.';
const CANCELLED = 'The sign-in was cancelled.';
const NOT_LISTENING = 'Aictors could not open a port on this computer for the sign-in.';
const NOT_SAVED =
  'Aictors could not save your sign-in on this computer. Check that you can write to the .aictors folder in your home folder and that the disk is not full, then sign in again.';
const UNFINISHED = 'Something went wrong and the sign-in was not finished. Sign in again.';
const NOT_REVOKED =
  'Signed out on this computer, but Backsaw could not be told. To end the connection there too, remove Aictors in your Backsaw settings.';

/** An error whose message is ours, so it may be shown. */
class Told extends Error {}
/** Backsaw did not answer, or not usefully: it says nothing about the sign-in. */
const unreachable = (status: number) => new BacksawError(UNREACHABLE, status);
/** Nothing here makes a BacksawError from Backsaw's own words. */
const isOurs = (err: unknown): err is Error => err instanceof Told || err instanceof BacksawError;

const Token = z.string().regex(/^[\x21-\x7e]{1,4000}$/);
const AccountSchema = z.object({
  /** The server that issued these, and the only one they are sent to. */
  origin: z.url(),
  client_id: z.string().min(1),
  access_token: Token,
  refresh_token: Token,
  /** When the access token ends, in epoch milliseconds. */
  expires_at: z.number(),
});
type StoredAccount = z.infer<typeof AccountSchema>;

const TokenReply = z.object({
  access_token: Token,
  refresh_token: Token.optional(),
  token_type: z.string().regex(/^bearer$/i),
  expires_in: z.number().positive().default(3600),
});
/** Backsaw's discovery document (RFC 8414), as much of it as is used. */
const ServerSchema = z.object({
  issuer: z.string(),
  authorization_endpoint: z.string(),
  token_endpoint: z.string(),
  registration_endpoint: z.string(),
  revocation_endpoint: z.string(),
});
type AuthServer = z.infer<typeof ServerSchema>;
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

/** The origin of an address tokens may be sent to: https, or http on this computer. */
function originOf(address: string): string | null {
  const url = URL.parse(address);
  if (!url || url.username || url.password) return null;
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return url.protocol === 'https:' || (url.protocol === 'http:' && loopback) ? url.origin : null;
}

/** The service's origin. Tokens go to it, so it is https, or this computer. */
export function backsawOrigin(address = process.env[BACKSAW_URL_ENV] || BACKSAW): string {
  const origin = originOf(address);
  if (!origin) {
    throw new Told(`${BACKSAW_URL_ENV} must be an https:// address, or one on this computer.`);
  }
  return origin;
}

const parse = (stored: unknown): StoredAccount | null =>
  AccountSchema.safeParse(stored).data ?? null;
const withoutAccount = ({ backsaw: _account, ...rest }: Credentials): Credentials => rest;

/** For `aictors doctor`: read from the file, so nothing is asked of the service. */
export async function signInLine(): Promise<string> {
  const account = parse((await readCredentials()).backsaw);
  return account
    ? `ok   Signed in to Backsaw (${new URL(account.origin).host}), for \`aictors run --cloud\``
    : '--   Not signed in to Backsaw: only `aictors run --cloud` needs it (`aictors login`)';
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

export function createAccount(
  options: { origin?: string; fetch?: typeof fetch; signInMs?: number } = {}
) {
  const origin = () => options.origin ?? backsawOrigin();
  let flow: Flow | null = null;
  /** The last attempt that ended, so its tab is answered at once. */
  let endedAttempt: string | null = null;
  /** Why there is no sign-in, until the next one starts. */
  let message: string | null = null;
  let refreshing: Promise<StoredAccount | null> | undefined;
  const servers = new Map<string, Promise<AuthServer>>();

  /** A request that needs no token, or carries one in its body. */
  const ask = (at: string, address: string, init: RequestInit = {}): Promise<Answer> =>
    send(at, address, init, { fetch: options.fetch, timeoutMs: REQUEST_MS }).catch(() => {
      throw unreachable(0);
    });

  const form = (at: string, address: string, fields: Record<string, string>) =>
    ask(at, address, { method: 'POST', body: new URLSearchParams(fields) });

  /** Where to sign in, from the server's own discovery document, held to its own origin. */
  function discover(at: string): Promise<AuthServer> {
    const known = servers.get(at);
    if (known) return known;
    const asked = (async () => {
      const answer = await ask(at, '/.well-known/oauth-authorization-server');
      const parsed = ServerSchema.safeParse(jsonOf(answer));
      if (!answer.ok || !parsed.success) throw unreachable(answer.status);
      for (const address of Object.values(parsed.data)) {
        if (URL.parse(address)?.origin !== at) throw new Told(ANOTHER_SITE);
      }
      return parsed.data;
    })();
    servers.set(at, asked);
    asked.catch(() => servers.delete(at));
    return asked;
  }

  /** New tokens for a code or a refresh token, or null when Backsaw refuses. */
  async function tokens(
    at: string,
    clientId: string,
    fields: Record<string, string>
  ): Promise<StoredAccount | null> {
    const { token_endpoint } = await discover(at);
    const answer = await form(at, token_endpoint, { ...fields, client_id: clientId });
    const body = jsonOf(answer);
    if (answer.status >= 400 && answer.status < 500 && Refusal.safeParse(body).success) return null;
    const parsed = TokenReply.safeParse(body);
    // A server may keep a refresh token going rather than send a new one.
    const refreshToken = parsed.data?.refresh_token ?? fields.refresh_token;
    if (!answer.ok || !parsed.success || !refreshToken) throw unreachable(answer.status);
    return {
      origin: at,
      client_id: clientId,
      access_token: parsed.data.access_token,
      refresh_token: refreshToken,
      expires_at: Date.now() + parsed.data.expires_in * 1000,
    };
  }

  /** Whether Backsaw was told. The refresh token takes its access tokens with it. */
  async function revoke(account: StoredAccount): Promise<boolean> {
    // The file may have been edited: a token still goes only where one may.
    if (originOf(account.origin) !== account.origin) return false;
    try {
      const { revocation_endpoint } = await discover(account.origin);
      const answer = await form(account.origin, revocation_endpoint, {
        token: account.refresh_token,
        token_type_hint: 'refresh_token',
        client_id: account.client_id,
      });
      return answer.ok;
    } catch {
      return false;
    }
  }

  /** The stored sign-in, if it is with the Backsaw this process talks to. */
  async function stored(): Promise<StoredAccount | null> {
    const account = parse((await readCredentials()).backsaw);
    return account?.origin === origin() ? account : null;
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
        next = await tokens(account.origin, account.client_id, {
          grant_type: 'refresh_token',
          refresh_token: account.refresh_token,
        });
        // Written only over the sign-in that was refreshed: meanwhile the person
        // may have signed out, or in again.
        const after = await updateCredentials((all) => {
          if (parse(all.backsaw)?.refresh_token !== account.refresh_token) return all;
          if (next) return { ...all, backsaw: next };
          message = ENDED;
          return withoutAccount(all);
        });
        return parse(after.backsaw);
      });
    } catch (err) {
      throw isOurs(err) ? err : new Told(NOT_SAVED, { cause: err });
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

  /** A token to send with a request: backsaw.ts asks for one each time. */
  async function accessToken(refused?: string): Promise<string> {
    if (!(await stored())) throw new SignInNeeded();
    const current = await fresh(refused).catch((err: unknown) => {
      // Worth trying again, whatever came back: the sign-in is still there.
      throw err instanceof BacksawError ? new BacksawError(NOT_RENEWED, 503) : err;
    });
    if (!current) throw new SignInNeeded(true);
    return current.access_token;
  }

  /** The names of the projects the sign-in reaches, or null when there is none. */
  async function projects(): Promise<string[] | null> {
    if (!(await stored())) return null;
    const client = new Backsaw(account, { fetch: options.fetch, timeoutMs: REQUEST_MS });
    const parsed = ProjectsReply.safeParse(jsonOf(await client.api('projects')));
    if (!parsed.success) throw unreachable(200);
    return parsed.data.projects.map((p) => plain(p.name, 200)).filter(Boolean);
  }

  async function status(): Promise<AccountStatus> {
    const none = { signed_in: false, pending: false, projects: [] };
    if (flow) return { ...none, pending: true, message: null };
    try {
      origin();
    } catch (err) {
      return { ...none, message: (err as Error).message };
    }
    let names: string[] | null;
    try {
      names = await projects();
    } catch (err) {
      if (err instanceof SignInNeeded && !(await stored())) return { ...none, message };
      const why = err instanceof Told ? err.message : null;
      return { ...none, signed_in: true, message: why ?? UNREACHABLE_PROJECTS };
    }
    if (!names) return { ...none, message };
    return { signed_in: true, pending: false, projects: names, message: null };
  }

  /** Listen on loopback, register, and say which page to open. */
  async function open(current: Flow, at: string, serve: (server: Server) => void) {
    const state = secret();
    const verifier = secret();
    let issuer = '';
    let clientId = '';
    let redirect = '';
    let hosts: string[] = [];
    let answered = false;

    /** The result of a callback that carries this sign-in's state. */
    async function finish(query: URLSearchParams): Promise<SignInResult> {
      // Which server answered (RFC 9207): Backsaw always says, and a code from
      // another must not be sent on.
      if (query.get('iss') !== issuer) return { ok: false, message: WRONG_ISSUER };
      if (query.get('error') === 'access_denied') return { ok: false, message: NOT_APPROVED };
      const code = query.get('code');
      if (query.has('error') || !code) return { ok: false, message: UNFINISHED };
      const account = await tokens(at, clientId, {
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
          replaced = parse(all.backsaw);
          return kept ? { ...all, backsaw: account } : all;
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
        message: isOurs(err) ? err.message : UNFINISHED,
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

    const listener = createServer((req, res) => {
      void answer(req, res).catch(() => res.destroy());
    });
    serve(listener);
    await new Promise<void>((ok, fail) => {
      listener.once('error', fail);
      listener.listen(0, '127.0.0.1', ok);
    });
    // Cancelled or replaced before there was a port to close.
    if (current.ended) {
      listener.close();
      throw new Told(CANCELLED);
    }
    const port = (listener.address() as AddressInfo).port;
    hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    redirect = `http://127.0.0.1:${port}${CALLBACK}`;

    const server = await discover(at);
    issuer = server.issuer;
    // Registered without the port, which differs each time (RFC 8252, 7.3).
    const registered = await ask(at, server.registration_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Aictors',
        redirect_uris: [`http://127.0.0.1${CALLBACK}`],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      }),
    });
    const client = z.object({ client_id: z.string().min(1) }).safeParse(jsonOf(registered));
    if (!registered.ok || !client.success) throw unreachable(registered.status);
    clientId = client.data.client_id;

    const page = new URL(server.authorization_endpoint);
    for (const [name, value] of Object.entries({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirect,
      state,
      code_challenge: digest(verifier).toString('base64url'),
      code_challenge_method: 'S256',
      resource: `${at}/mcp`,
      scope: SCOPE,
    })) {
      page.searchParams.set(name, value);
    }
    return page.href;
  }

  /** Start signing in. One at a time: a new one takes the place of the last. */
  async function signIn(attempt: string = randomUUID(), again = false): Promise<SignIn> {
    const at = origin();
    if (!again && (await stored())) {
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
    current.url = open(current, at, (s) => (server = s));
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
      const why = current.ended || isOurs(err) ? (err as Error).message : NOT_LISTENING;
      current.end({ ok: false, message: why });
      throw new Error(why, { cause: err });
    }
  }

  /**
   * Sign in from a terminal: over the sign-in there is, if any. Rejects, in
   * words to show, when it does not end in one.
   */
  async function login(terminal: {
    open: (url: string) => void;
    say: (line: string) => void;
  }): Promise<void> {
    const { url, done } = await signIn(undefined, true);
    terminal.say(
      `Sign in to Backsaw in your browser. If it did not open, go to this address on this computer:\n\n  ${url}\n\nIf you use Backsaw with an email address, sign in at ${origin()} in that browser first.\nThe connection acts as you: it can do whatever your role on each project allows.`
    );
    terminal.open(url);
    const result = await done;
    if (!result.ok) throw new Told(result.message);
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

  /** Forget the sign-in here first, then tell Backsaw. Resolves to what happened, in words. */
  async function signOut(): Promise<string> {
    cancel();
    const before = (await readCredentials()).backsaw;
    let account = parse(before);
    if (before !== undefined) {
      try {
        await updateCredentials((all) => {
          account = parse(all.backsaw);
          return withoutAccount(all);
        });
      } catch (err) {
        // It cannot be forgotten here, so at least end it there.
        if (account) await revoke(account);
        throw err;
      }
    }
    if (!account) return 'You were not signed in to Backsaw.';
    if (await revoke(account)) return 'Signed out of Backsaw.';
    return (message = NOT_REVOKED);
  }

  const account = {
    get origin() {
      return origin();
    },
    accessToken,
    status,
    signIn,
    login,
    cancel,
    address,
    signOut,
  };
  return account;
}

export type Account = ReturnType<typeof createAccount>;

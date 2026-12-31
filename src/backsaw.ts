// The person's Backsaw account (https://backsaw.app), for `aictors login`,
// `aictors logout` and `aictors run --cloud`: an OAuth sign-in in their own
// browser (PKCE, a loopback redirect), and requests made with it.
//
// The tokens live in `~/.aictors/credentials.json`, beside the model connection
// and never mixed with it. They go to the server that issued them and nowhere
// else: no redirect is followed, and no error, log line or project file ever
// holds one. Nothing here calls a model, and the MCP server never reaches this
// module (test/no-model.test.ts).

import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';

import { readCredentials, updateCredentials } from './credentials-file.ts';

const BACKSAW = 'https://backsaw.app';
/** Another address for the service, for development (CONTRIBUTING.md). */
export const BACKSAW_URL_ENV = 'AICTORS_BACKSAW_URL';
const REQUEST_TIMEOUT_MS = 60_000;
const SIGN_IN_TIMEOUT_MS = 5 * 60_000;
/** A token this close to its end is refreshed first. */
const EXPIRY_MARGIN_MS = 60_000;

/** `status` is 0 when no answer came. */
export class BacksawError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
  /** Worth asking again: nothing answered, or the service was busy or down. */
  get passing(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

export class SignInNeeded extends Error {}

/** Text from the service, fit for a terminal: one line, no control characters. */
export const plain = (text: string, max = 500): string =>
  text
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ')
    .trim()
    .slice(0, max);

/** The service's origin. Tokens go to it, so it is https, or this computer. */
export function backsawOrigin(address = process.env[BACKSAW_URL_ENV] || BACKSAW): string {
  const url = URL.parse(address);
  const loopback = url && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname);
  if (!url || (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))) {
    throw new Error(`${BACKSAW_URL_ENV} must be an https:// address, or one on this computer.`);
  }
  return url.origin;
}

const token = z.string().regex(/^[\x21-\x7e]{1,4000}$/);

const SignInSchema = z.object({
  /** The server that issued these, and the only one they are sent to. */
  origin: z.url(),
  client_id: z.string().min(1),
  access_token: token,
  refresh_token: token,
  /** When the access token ends, in epoch milliseconds. */
  expires_at: z.number(),
});
type SignIn = z.infer<typeof SignInSchema>;

const parseSignIn = (stored: unknown): SignIn | null => SignInSchema.safeParse(stored).data ?? null;
const storedSignIn = async () => parseSignIn((await readCredentials()).backsaw);

/** For `aictors doctor`: read from the file, so nothing is asked of the service. */
export async function signInLine(): Promise<string> {
  const stored = await storedSignIn();
  return stored
    ? `ok   Signed in to Backsaw (${new URL(stored.origin).host}), for \`aictors run --cloud\``
    : '--   Not signed in to Backsaw: only `aictors run --cloud` needs it (`aictors login`)';
}

const TokensSchema = z.object({
  access_token: token,
  refresh_token: token.optional(),
  expires_in: z.number().positive().default(3600),
});

const ServerSchema = z.object({
  issuer: z.string(),
  authorization_endpoint: z.string(),
  token_endpoint: z.string(),
  registration_endpoint: z.string(),
  revocation_endpoint: z.string(),
  authorization_response_iss_parameter_supported: z.boolean().optional(),
});
type Server = z.infer<typeof ServerSchema>;

export type Answer = { status: number; ok: boolean; body: Uint8Array };

export const jsonOf = (answer: Answer): unknown => {
  try {
    return JSON.parse(new TextDecoder().decode(answer.body));
  } catch {
    return null;
  }
};

export class Backsaw {
  readonly origin: string;
  private readonly fetchFn: typeof fetch;
  private server: Promise<Server> | undefined;
  private refreshing: Promise<string> | undefined;

  constructor(options: { origin?: string; fetch?: typeof fetch } = {}) {
    this.origin = options.origin ?? backsawOrigin();
    this.fetchFn = options.fetch ?? fetch;
  }

  get host(): string {
    return new URL(this.origin).host;
  }

  /** One request, answered in full. Never to another origin, never through a redirect. */
  private async send(address: string, init: RequestInit = {}): Promise<Answer> {
    const url = new URL(address, this.origin);
    if (url.origin !== this.origin) {
      throw new Error(`Refusing to send a request meant for ${this.host} anywhere else.`);
    }
    try {
      const res = await this.fetchFn(url, {
        ...init,
        redirect: 'manual',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      return {
        status: res.status,
        ok: res.ok,
        body: new Uint8Array(await res.arrayBuffer()),
      };
    } catch {
      // Not the cause: only that nothing usable came back.
      throw new BacksawError(`Could not reach Backsaw at ${this.host}.`, 0);
    }
  }

  private form(address: string, fields: Record<string, string>): Promise<Answer> {
    return this.send(address, { method: 'POST', body: new URLSearchParams(fields) });
  }

  /** Where to sign in, from the server's own discovery document, held to its own origin. */
  private discover(): Promise<Server> {
    this.server ??= (async () => {
      const answer = await this.send('/.well-known/oauth-authorization-server');
      const parsed = ServerSchema.safeParse(jsonOf(answer));
      if (!answer.ok || !parsed.success) {
        throw new BacksawError(
          `${this.host} did not say how to sign in (${answer.status}).`,
          answer.status
        );
      }
      const s = parsed.data;
      for (const address of [
        s.issuer,
        s.authorization_endpoint,
        s.token_endpoint,
        s.registration_endpoint,
        s.revocation_endpoint,
      ]) {
        if (URL.parse(address)?.origin !== this.origin) {
          throw new Error(
            `${this.host} named a sign-in address on another site, so it was not used.`
          );
        }
      }
      return s;
    })();
    this.server.catch(() => (this.server = undefined));
    return this.server;
  }

  /**
   * Sign in through the person's browser: it opens Backsaw, they allow it, and
   * Backsaw sends the browser back here with a code. The address is printed too.
   */
  async signIn(options: {
    open: (url: string) => void;
    say: (line: string) => void;
    timeoutMs?: number;
  }): Promise<void> {
    const server = await this.discover();
    const registered = await this.send(server.registration_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Aictors',
        // No port: a loopback redirect may use whichever is free (RFC 8252 7.3).
        redirect_uris: ['http://127.0.0.1/callback'],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      }),
    });
    const client = z.object({ client_id: z.string().min(1) }).safeParse(jsonOf(registered));
    if (!registered.ok || !client.success) {
      throw new BacksawError(
        `Backsaw did not accept this sign-in (${registered.status}).`,
        registered.status
      );
    }
    const { client_id } = client.data;
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const { code, redirectUri } = await callback({
      state,
      server,
      timeoutMs: options.timeoutMs ?? SIGN_IN_TIMEOUT_MS,
      ready: (redirect) => {
        const url = new URL(server.authorization_endpoint);
        const query = {
          response_type: 'code',
          client_id,
          redirect_uri: redirect,
          scope: 'tasks',
          state,
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method: 'S256',
        };
        for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
        options.say(
          `Sign in to Backsaw in your browser. If it did not open, go to:\n\n  ${url}\n\nIf you use Backsaw with an email address, sign in at ${this.origin} in that browser first.`
        );
        options.open(url.href);
      },
    });
    const answer = await this.form(server.token_endpoint, {
      grant_type: 'authorization_code',
      code,
      client_id,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    });
    const tokens = TokensSchema.safeParse(jsonOf(answer));
    if (!answer.ok || !tokens.success || !tokens.data.refresh_token) {
      throw new BacksawError(
        `Backsaw did not finish the sign-in (${answer.status}). Run \`aictors login\` to try again.`,
        answer.status
      );
    }
    const { access_token, refresh_token, expires_in } = tokens.data;
    const backsaw: SignIn = {
      origin: this.origin,
      client_id,
      access_token,
      refresh_token,
      expires_at: Date.now() + expires_in * 1000,
    };
    await updateCredentials((current) => ({ ...current, backsaw }));
  }

  /** A token to send. `refused` is one the service has just turned down. */
  private async accessToken(refused?: string): Promise<string> {
    const current = await storedSignIn();
    if (current?.origin !== this.origin) {
      throw new SignInNeeded('You are not signed in to Backsaw. Run `aictors login` first.');
    }
    if (current.access_token !== refused && current.expires_at > Date.now() + EXPIRY_MARGIN_MS) {
      return current.access_token;
    }
    // One refresh at a time: the refresh token works once.
    this.refreshing ??= this.refresh(current).finally(() => (this.refreshing = undefined));
    return this.refreshing;
  }

  private async refresh(old: SignIn): Promise<string> {
    const answer = await this.form((await this.discover()).token_endpoint, {
      grant_type: 'refresh_token',
      refresh_token: old.refresh_token,
      client_id: old.client_id,
    });
    const tokens = TokensSchema.safeParse(jsonOf(answer));
    if (answer.ok && tokens.success) {
      const { access_token, refresh_token = old.refresh_token, expires_in } = tokens.data;
      const next = {
        ...old,
        access_token,
        refresh_token,
        expires_at: Date.now() + expires_in * 1000,
      };
      // Saved before it is used: the old refresh token is spent. Someone who
      // signed out, or in again, meanwhile keeps what they did.
      let kept: SignIn | null = null;
      await updateCredentials((current) => {
        const stored = parseSignIn(current.backsaw);
        const ours = stored?.refresh_token === old.refresh_token;
        kept = ours ? next : stored;
        return ours ? { ...current, backsaw: next } : current;
      });
      return this.use(kept);
    }
    if (answer.ok || answer.status === 429 || answer.status >= 500) {
      throw new BacksawError(`Backsaw could not renew your sign-in (${answer.status}).`, 503);
    }
    // Refused. Another `aictors` may have used the refresh token a moment ago:
    // give it time to save the new one before calling the sign-in over.
    for (let tries = 0; tries < 10; tries++) {
      const stored = await storedSignIn();
      if (stored?.refresh_token !== old.refresh_token) return this.use(stored);
      await sleep(300);
    }
    return this.use(null);
  }

  private use(signIn: SignIn | null): string {
    if (signIn?.origin === this.origin) return signIn.access_token;
    throw new SignInNeeded('Your Backsaw sign-in has ended. Run `aictors login` to sign in again.');
  }

  /** A request to Backsaw's API as the person signed in. A 401 is refreshed and tried once more. */
  async api(path: string, init: { method?: string; json?: unknown } = {}): Promise<Answer> {
    const attempt = (bearer: string) =>
      this.send(`/api/v1/${path}`, {
        method: init.method ?? 'GET',
        headers: {
          authorization: `Bearer ${bearer}`,
          ...(init.json === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(init.json === undefined ? {} : { body: JSON.stringify(init.json) }),
      });
    const bearer = await this.accessToken();
    let answer = await attempt(bearer);
    if (answer.status === 401) answer = await attempt(await this.accessToken(bearer));
    if (answer.ok) return answer;
    if (answer.status === 401) this.use(null);
    const said = z.object({ error: z.string().min(1) }).safeParse(jsonOf(answer));
    throw new BacksawError(
      said.success ? plain(said.data.error) : `Backsaw answered ${answer.status}.`,
      answer.status
    );
  }

  /** End a sign-in at the server. */
  private async revoke(signIn: SignIn): Promise<void> {
    const answer = await this.form((await this.discover()).revocation_endpoint, {
      token: signIn.refresh_token,
      token_type_hint: 'refresh_token',
      client_id: signIn.client_id,
    });
    if (!answer.ok) throw new BacksawError(`Backsaw answered ${answer.status}.`, answer.status);
  }

  /** `aictors logout`: revoked by the server that issued it, then forgotten here whatever it says. */
  static async signOut(options: { fetch?: typeof fetch } = {}): Promise<string> {
    const signIn = await storedSignIn();
    let revoked = true;
    if (signIn) {
      try {
        const backsaw = new Backsaw({ ...options, origin: backsawOrigin(signIn.origin) });
        await backsaw.revoke(signIn);
      } catch {
        revoked = false;
      }
    }
    await updateCredentials(({ backsaw: _forgotten, ...rest }) => rest);
    if (!signIn) return 'You were not signed in to Backsaw.';
    return revoked
      ? 'Signed out of Backsaw.'
      : 'Signed out here, but Backsaw could not be told, so the sign-in stays valid there until it expires.';
  }
}

const PAGE = (text: string) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>Aictors</title><body style="font:16px/1.5 system-ui;max-width:32rem;margin:20vh auto;padding:0 1rem"><h1 style="font-size:1.25rem">Aictors</h1><p>${text}</p></body></html>`;

/** Listen on this computer, on any free port, for the one answer that carries our `state`. */
function callback(options: {
  state: string;
  server: Server;
  timeoutMs: number;
  ready: (redirectUri: string) => void;
}): Promise<{ code: string; redirectUri: string }> {
  return new Promise((ok, fail) => {
    let redirectUri = '';
    const listener = createServer((req, res) => {
      const url = URL.parse(req.url ?? '', 'http://127.0.0.1');
      const say = (status: number, text: string, then?: () => void) =>
        res
          .writeHead(status, {
            'content-type': 'text/html; charset=utf-8',
            'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
            'referrer-policy': 'no-referrer',
            'cache-control': 'no-store',
            connection: 'close',
          })
          .end(PAGE(text), then);
      if (req.method !== 'GET' || url?.pathname !== '/callback') return say(404, 'Not found.');
      const q = url.searchParams;
      // Not the answer to our question: any page could send the browser here.
      // It is refused and the wait goes on, so it cannot end a real sign-in.
      if (q.get('state') !== options.state) {
        return say(400, 'This sign-in was not started by Aictors on this computer.');
      }
      const iss = q.get('iss');
      const issOk = iss
        ? iss === options.server.issuer
        : !options.server.authorization_response_iss_parameter_supported;
      const code = q.get('code');
      const done = (text: string, settle: () => void) =>
        say(200, `${text} You can close this tab and go back to your terminal.`, () => {
          close();
          settle();
        });
      if (issOk && code) return done('Backsaw has answered.', () => ok({ code, redirectUri }));
      return done('You were not signed in.', () =>
        fail(
          new Error(
            q.get('error') === 'access_denied'
              ? 'Signing in to Backsaw was cancelled in the browser.'
              : 'Backsaw did not finish the sign-in. Run `aictors login` to try again.'
          )
        )
      );
    });
    const close = () => {
      clearTimeout(timer);
      listener.close();
      listener.closeAllConnections();
    };
    const timer = setTimeout(() => {
      close();
      fail(new Error('Nobody signed in to Backsaw in time. Run `aictors login` to try again.'));
    }, options.timeoutMs);
    listener.once('error', (err) => {
      close();
      fail(err);
    });
    listener.listen(0, '127.0.0.1', () => {
      redirectUri = `http://127.0.0.1:${(listener.address() as AddressInfo).port}/callback`;
      options.ready(redirectUri);
    });
  });
}

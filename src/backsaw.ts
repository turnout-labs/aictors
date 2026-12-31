// Requests to Backsaw's API (https://backsaw.app/auth.md) as the person signed
// in, for `aictors run --cloud` and the account's list of projects.
//
// Signing in, and everything that keeps a sign-in, is account.ts: this module
// is handed a token for each request and stores nothing. A request goes to the
// one server the sign-in is with, and no redirect is followed. Nothing here
// calls a model, and the MCP server never reaches it (test/no-model.test.ts).

import { z } from 'zod';

const REQUEST_TIMEOUT_MS = 60_000;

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

export class SignInNeeded extends Error {
  constructor(ended = false) {
    super(
      ended
        ? 'Your Backsaw sign-in has ended. Run `aictors login` to sign in again.'
        : 'You are not signed in to Backsaw. Run `aictors login` first.'
    );
  }
}

/** Text from the service, fit for a terminal: one line, no control characters. */
export const plain = (text: string, max = 500): string =>
  text
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ')
    .trim()
    .slice(0, max);

export type Answer = { status: number; ok: boolean; body: Uint8Array };

export const jsonOf = (answer: Answer): unknown => {
  try {
    return JSON.parse(new TextDecoder().decode(answer.body));
  } catch {
    return null;
  }
};

/** One request, answered in full. Never to another origin, never through a redirect. */
export async function send(
  origin: string,
  address: string,
  init: RequestInit,
  options: { fetch?: typeof fetch; timeoutMs?: number } = {}
): Promise<Answer> {
  const url = new URL(address, origin);
  const { host } = new URL(origin);
  if (url.origin !== origin) {
    throw new Error(`Refusing to send a request meant for ${host} anywhere else.`);
  }
  try {
    const res = await (options.fetch ?? fetch)(url, {
      ...init,
      redirect: 'manual',
      signal: AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS),
    });
    return { status: res.status, ok: res.ok, body: new Uint8Array(await res.arrayBuffer()) };
  } catch {
    // Not the cause: only that nothing usable came back.
    throw new BacksawError(`Could not reach Backsaw at ${host}.`, 0);
  }
}

/** Where requests go, and a token for them: account.ts. */
export type TokenSource = {
  readonly origin: string;
  /** `refused` is one the service has just turned down. Throws SignInNeeded without a sign-in. */
  accessToken(refused?: string): Promise<string>;
};

export class Backsaw {
  private readonly account: TokenSource;
  private readonly options: { fetch?: typeof fetch; timeoutMs?: number };

  constructor(account: TokenSource, options: { fetch?: typeof fetch; timeoutMs?: number } = {}) {
    this.account = account;
    this.options = options;
  }

  /** A request to Backsaw's API as the person signed in. A 401 is refreshed and tried once more. */
  async api(path: string, init: { method?: string; json?: unknown } = {}): Promise<Answer> {
    const attempt = (bearer: string) =>
      send(
        this.account.origin,
        `/api/v1/${path}`,
        {
          method: init.method ?? 'GET',
          headers: {
            authorization: `Bearer ${bearer}`,
            ...(init.json === undefined ? {} : { 'content-type': 'application/json' }),
          },
          ...(init.json === undefined ? {} : { body: JSON.stringify(init.json) }),
        },
        this.options
      );
    const bearer = await this.account.accessToken();
    let answer = await attempt(bearer);
    if (answer.status === 401) answer = await attempt(await this.account.accessToken(bearer));
    if (answer.ok) return answer;
    if (answer.status === 401) throw new SignInNeeded(true);
    const said = z.object({ error: z.string().min(1) }).safeParse(jsonOf(answer));
    throw new BacksawError(
      said.success ? plain(said.data.error) : `Backsaw answered ${answer.status}.`,
      answer.status
    );
  }
}

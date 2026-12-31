// A run's browser can be one that is already running elsewhere: a hosted
// browser service, or any Chrome that gives out a DevTools address. The address
// comes from AICTORS_BROWSER_URL and nowhere else, because it usually carries a
// key; a service that wants the key in a header instead takes it from
// AICTORS_BROWSER_TOKEN. This is the only module that reads either: the host may
// be shown, the rest never is, in a message, a file, a log or a reply to the model.

export const BROWSER_URL_ENV = 'AICTORS_BROWSER_URL';
const BROWSER_TOKEN_ENV = 'AICTORS_BROWSER_TOKEN';

export type RemoteBrowser = {
  /** The whole address, key included. Only for Playwright to connect to. */
  url: string;
  /** Sent as `Authorization: Bearer`, when the service wants one. Only for Playwright too. */
  token: string | null;
  /** Safe to show. */
  host: string;
  /** On this computer, so it reaches what this computer does. */
  loopback: boolean;
};

const LOOPBACK = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/;

/** The remote browser to use, or null to start Chrome here. Throws on an address it cannot use. */
export function remoteBrowser(
  env: Record<string, string | undefined> = process.env
): RemoteBrowser | null {
  const text = env[BROWSER_URL_ENV]?.trim();
  const token = env[BROWSER_TOKEN_ENV]?.trim() || null;
  if (!text) {
    if (!token) return null;
    throw new Error(
      `${BROWSER_TOKEN_ENV} is set without ${BROWSER_URL_ENV}, the address of the browser it is for. Set both, or neither.`
    );
  }
  const url = URL.parse(text);
  if (!url || !/^(wss?|https?):$/.test(url.protocol)) {
    throw new Error(
      `${BROWSER_URL_ENV} is not a browser address: it needs to start with wss://.`
    );
  }
  const loopback = LOOPBACK.test(url.hostname);
  // Not https:// either: Playwright would ask it for the DevTools address, and send
  // the key to whatever came back, ws:// included.
  if (!loopback && url.protocol !== 'wss:') {
    throw new Error(
      `${BROWSER_URL_ENV} needs wss:// for a browser on another computer: anything else could send its key unencrypted.`
    );
  }
  return { url: url.href, token, host: url.host, loopback };
}

/**
 * Why connecting failed. Playwright's message holds the address and whatever
 * the service answered, so only a known reason is taken from it.
 */
export function connectError(host: string, error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  const status = message.match(/(?:Unexpected status|WebSocket error: \S+) ([1-5]\d\d)\b/)?.[1];
  const code = message.match(/\b(?:ECONN[A-Z]+|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH)\b/)?.[0];
  const reason = status
    ? `it answered ${status}`
    : (code ?? (/Timeout \d+ms exceeded/.test(message) ? 'it did not answer in time' : null));
  return `Could not connect to the remote browser at ${host}${reason ? ` (${reason})` : ''}. Check that ${BROWSER_URL_ENV} (and ${BROWSER_TOKEN_ENV}, if the service needs one) is current and that the session is still open.`;
}

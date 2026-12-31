// A small stand-in for Backsaw: its sign-in (discovery, registration, PKCE,
// rotating refresh tokens) and the checklist runs `aictors run --cloud` asks for.
// It is as strict as the real one where being loose would hide a mistake.

import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Seen = {
  method: string;
  path: string;
  body: string;
  auth: string | undefined;
};

export type FakeRun = Record<string, unknown> & { id: string; state: string };

export async function fakeBacksaw() {
  const seen: Seen[] = [];
  /** Every token ever issued, to look for in places they must not be. */
  const issued: string[] = [];
  const codes = new Map<string, { client: string; redirect: string; challenge: string }>();
  const access = new Set<string>();
  const refresh = new Map<string, string>();
  const files = new Map<string, string | Buffer>();
  /** What each read of the run answers, in turn; the last one repeats. */
  let states: Array<Partial<FakeRun>> = [{ state: 'done', outcome: 'passed' }];
  /** Answers given before the usual ones, by `METHOD path`. `drop` cuts the connection. */
  const faults: Array<{ on: string; status: number | 'drop'; body?: unknown; to?: string }> = [];
  let discovery: Record<string, unknown> = {};
  let origin = '';
  let stopped = false;

  const issue = (client: string) => {
    const pair = { access: `bsm_access_${randomUUID()}`, refresh: `bsm_refresh_${randomUUID()}` };
    issued.push(pair.access, pair.refresh);
    access.add(pair.access);
    refresh.set(pair.refresh, client);
    return {
      access_token: pair.access,
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: pair.refresh,
      scope: 'tasks',
    };
  };
  const run = (more: Partial<FakeRun> = {}) => ({
    id: 'run_1',
    project: 'shop',
    state: 'starting',
    failure: null,
    error: null,
    outcome: null,
    url: 'https://shop.example.com/',
    actor: 'Shopper',
    checks: [],
    score: null,
    minutes: 2,
    created_at: Date.now(),
    finished_at: null,
    files: [],
    page: `${origin}/t/shop/checklists`,
    ...more,
  });

  const read = async (req: IncomingMessage) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    return body;
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, origin);
    const body = await read(req);
    const on = `${req.method} ${url.pathname}`;
    seen.push({
      method: req.method!,
      path: url.pathname + url.search,
      body,
      auth: req.headers.authorization,
    });
    const json = (status: number, data: unknown) =>
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));

    const at = faults.findIndex((f) => f.on === on);
    if (at >= 0) {
      const [fault] = faults.splice(at, 1);
      if (fault!.status === 'drop') return req.socket.destroy();
      if (fault!.to) return res.writeHead(fault!.status, { location: fault!.to }).end();
      return json(fault!.status, fault!.body ?? {});
    }

    if (on === 'GET /.well-known/oauth-authorization-server') {
      return json(200, {
        issuer: origin,
        authorization_endpoint: `${origin}/oauth/authorize`,
        token_endpoint: `${origin}/oauth/token`,
        registration_endpoint: `${origin}/oauth/register`,
        revocation_endpoint: `${origin}/oauth/revoke`,
        authorization_response_iss_parameter_supported: true,
        ...discovery,
      });
    }
    if (on === 'POST /oauth/register') {
      const asked = JSON.parse(body);
      if (asked.redirect_uris?.[0] !== 'http://127.0.0.1/callback') {
        return json(400, { error: 'invalid_redirect_uri' });
      }
      return json(201, { client_id: 'client-1', client_name: asked.client_name });
    }
    if (on === 'GET /oauth/authorize') {
      const q = url.searchParams;
      const redirect = new URL(q.get('redirect_uri')!);
      if (
        q.get('client_id') !== 'client-1' ||
        q.get('response_type') !== 'code' ||
        q.get('code_challenge_method') !== 'S256' ||
        !/^[\w-]{43}$/.test(q.get('code_challenge') ?? '') ||
        // Optional, but never another one's.
        (q.has('resource') && q.get('resource') !== `${origin}/mcp`) ||
        redirect.hostname !== '127.0.0.1' ||
        redirect.pathname !== '/callback'
      ) {
        return json(400, { error: 'invalid_request' });
      }
      const code = randomUUID();
      codes.set(code, {
        client: 'client-1',
        redirect: redirect.href,
        challenge: q.get('code_challenge')!,
      });
      redirect.searchParams.set('code', code);
      redirect.searchParams.set('state', q.get('state')!);
      redirect.searchParams.set('iss', origin);
      return res.writeHead(303, { location: redirect.href }).end();
    }
    if (on === 'POST /oauth/token') {
      const f = new URLSearchParams(body);
      const client = f.get('client_id')!;
      if (f.get('grant_type') === 'authorization_code') {
        const grant = codes.get(f.get('code')!);
        codes.delete(f.get('code')!);
        const proof = createHash('sha256').update(f.get('code_verifier')!).digest('base64url');
        if (
          !grant ||
          grant.client !== client ||
          grant.redirect !== f.get('redirect_uri') ||
          grant.challenge !== proof
        ) {
          return json(400, { error: 'invalid_grant' });
        }
        return json(200, issue(client));
      }
      // Works once, as the real one's does.
      const owner = refresh.get(f.get('refresh_token')!);
      refresh.delete(f.get('refresh_token')!);
      if (owner !== client) return json(400, { error: 'invalid_grant' });
      return json(200, issue(client));
    }
    if (on === 'POST /oauth/revoke') {
      const f = new URLSearchParams(body);
      refresh.delete(f.get('token')!);
      access.clear();
      return json(200, {});
    }

    if (!access.has((req.headers.authorization ?? '').replace('Bearer ', ''))) {
      return json(401, { error: 'Sign in again.' });
    }
    if (on === 'GET /api/v1/projects') {
      return json(200, { projects: [{ slug: 'shop', name: 'Mug Shop' }] });
    }
    if (on === 'POST /api/v1/checklist-runs') return json(200, run());
    // A run is found only in its own project.
    if (url.searchParams.get('project') !== 'shop') return json(404, { error: 'Not found.' });
    if (on === 'GET /api/v1/checklist-runs/run_1') {
      const next = states.length > 1 ? states.shift()! : states[0]!;
      const over = stopped ? { state: 'cancelled', outcome: null } : {};
      return json(200, run({ files: [...files.keys()], ...next, ...over }));
    }
    if (on === 'POST /api/v1/checklist-runs/run_1/stop') {
      stopped = true;
      return json(200, run({ state: 'cancelled' }));
    }
    const file = files.get(url.pathname.replace('/api/v1/checklist-runs/run_1/files/', ''));
    if (req.method === 'GET' && file !== undefined) return res.writeHead(200).end(file);
    return json(404, { error: 'Not found.' });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    origin,
    seen,
    issued,
    files,
    faults,
    paths: () => seen.map((s) => `${s.method} ${s.path}`),
    setStates: (next: Array<Partial<FakeRun>>) => (states = next),
    setDiscovery: (more: Record<string, unknown>) => (discovery = more),
    reset() {
      seen.length = 0;
      faults.length = 0;
      files.clear();
      discovery = {};
      stopped = false;
      states = [{ state: 'done', outcome: 'passed' }];
    },
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

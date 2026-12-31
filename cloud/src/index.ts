// The cloud service's API. Every route but /health needs a token, and a token
// sees only its own workspace's runs.
//
//   POST /v1/runs                  start a run
//   GET  /v1/runs                  the latest 50
//   GET  /v1/runs/:id              one run, with the files it has so far
//   GET  /v1/runs/:id/files/<path> one of those files
//   POST /v1/runs/:id/stop         end it at its next step

import {
  type CloudRun,
  MAX_REQUEST_BYTES,
  RUN_FILE,
  RunRequestSchema,
} from '../../src/cloud-protocol.ts';
import { rebase } from '../../src/rebase.ts';
import type { Env } from './env.ts';

export { RunContainer } from './run-container.ts';

const COLUMNS =
  'id, checklist, url, model, status, outcome, error, last, steps, created_at, finished_at';

const TYPES: Record<string, string> = {
  json: 'application/json',
  jsonl: 'text/plain; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
};

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const problem = (status: number, error: string) => json({ error }, status);

async function workspaceOf(request: Request, env: Env): Promise<string | null> {
  const token = /^Bearer (\S+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return env.DB.prepare('SELECT workspace FROM tokens WHERE hash = ? AND revoked_at IS NULL')
    .bind(hash)
    .first<string>('workspace');
}

const findRun = (env: Env, workspace: string, id: string) =>
  env.DB.prepare(`SELECT ${COLUMNS} FROM runs WHERE id = ? AND workspace = ?`)
    .bind(id, workspace)
    .first<CloudRun>();

/** The body, or null as soon as it is over the limit. */
async function readBody(request: Request): Promise<string | null> {
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_REQUEST_BYTES) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

async function startRun(request: Request, env: Env, workspace: string): Promise<Response> {
  const body = await readBody(request);
  if (body === null) return problem(413, 'The request is over 1 MB.');
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return problem(400, 'The body is not valid JSON.');
  }
  const parsed = RunRequestSchema.safeParse(data);
  if (!parsed.success) {
    // Field names and rules only: zod's messages never repeat a value such as the key.
    return problem(
      400,
      parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('\n')
    );
  }
  const run = parsed.data;
  const id = crypto.randomUUID();
  // One statement, so two requests at once cannot both take the last place.
  const taken = await env.DB.prepare(
    `INSERT INTO runs (id, workspace, checklist, url, model, status, created_at)
     SELECT ?1, ?2, ?3, ?4, ?5, 'starting', ?6
     WHERE (SELECT COUNT(*) FROM runs
            WHERE workspace = ?2 AND status IN ('starting', 'running')) < ?7`
  )
    .bind(
      id,
      workspace,
      run.checklist,
      rebase(run.definition.url, run.base_url),
      run.connection.model,
      new Date().toISOString(),
      Number(env.MAX_CONCURRENT_RUNS)
    )
    .run();
  if (taken.meta.changes === 0) {
    return problem(
      429,
      `This workspace already has ${env.MAX_CONCURRENT_RUNS} runs going. Try again when one ends.`
    );
  }
  const error = await env.RUNS.getByName(id).start(id, workspace, JSON.stringify(run));
  if (error) return problem(503, error);
  return json(await findRun(env, workspace, id), 201);
}

async function listFiles(env: Env, prefix: string): Promise<string[]> {
  const files: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.RESULTS.list({ prefix, cursor });
    files.push(...page.objects.map((o) => o.key.slice(prefix.length)));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return files;
}

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  const { method } = request;
  if (pathname === '/health') return json({ ok: true });
  const workspace = await workspaceOf(request, env);
  if (!workspace) return problem(401, 'A valid API token is needed.');

  if (pathname === '/v1/runs') {
    if (method === 'POST') return startRun(request, env, workspace);
    if (method !== 'GET') return problem(405, 'Method not allowed.');
    const { results } = await env.DB.prepare(
      `SELECT ${COLUMNS} FROM runs WHERE workspace = ? ORDER BY created_at DESC LIMIT 50`
    )
      .bind(workspace)
      .all<CloudRun>();
    return json({ runs: results });
  }

  const match = /^\/v1\/runs\/([0-9a-f-]{36})(?:\/(stop|files\/(.+)))?$/.exec(pathname);
  const run = match && (await findRun(env, workspace, match[1]!));
  if (!match || !run) return problem(404, 'Not found.');
  const [, id, action, file] = match;
  if (method !== (action === 'stop' ? 'POST' : 'GET')) return problem(405, 'Method not allowed.');
  const prefix = `${workspace}/${id}/`;
  if (action === 'stop') {
    await env.RUNS.getByName(id!).stop();
    return json({ ok: true }, 202);
  }
  if (!file) return json({ ...run, files: await listFiles(env, prefix) });
  const object = RUN_FILE.test(file) ? await env.RESULTS.get(prefix + file) : null;
  if (!object) return problem(404, 'Not found.');
  return new Response(object.body, {
    headers: {
      'content-type': TYPES[file.split('.').pop()!]!,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (err) {
      console.error('A request failed', (err as Error).message);
      return problem(500, 'Something went wrong. Try again.');
    }
  },
} satisfies ExportedHandler<Env>;

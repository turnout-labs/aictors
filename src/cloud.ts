// `aictors run <checklist> --cloud`: sends the checklist, its actor and the
// person's own model connection to an Aictors cloud service (cloud/, on
// someone's Cloudflare account), follows the run, and writes its files to
// `.aictors/runs/` so the viewer and Studio show it like any other.
//
// Policy line: this calls the cloud service and never a model. Only the CLI
// imports it; the MCP server never does (test/no-model.test.ts).

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import {
  type CloudRun,
  CloudRunSchema,
  isOver,
  RUN_FILE,
  type RunRequest,
  RunRequestSchema,
} from './cloud-protocol.ts';
import type { Connection } from './credentials.ts';
import {
  ActorSchema,
  ChecklistSchema,
  ConfigSchema,
  describeIssues,
  readJson,
  RunSchema,
  sdDir,
  writeFileAtomic,
  writeJsonAtomic,
} from './files.ts';
import { stamp } from './run.ts';

export type CloudService = { url: string; token: string };

export function cloudService(env: NodeJS.ProcessEnv = process.env): CloudService {
  const { AICTORS_CLOUD_URL: address, AICTORS_CLOUD_TOKEN: token } = env;
  if (!address || !token) {
    throw new Error(
      'No cloud service: set AICTORS_CLOUD_URL and AICTORS_CLOUD_TOKEN (docs/cloud.md says how to deploy one).'
    );
  }
  const url = URL.parse(address);
  const local = url && ['localhost', '127.0.0.1'].includes(url.hostname);
  // The request carries the person's model key.
  if (!url || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) {
    throw new Error('AICTORS_CLOUD_URL must be an https:// address.');
  }
  return { url: url.href.replace(/\/+$/, ''), token };
}

/** Read the project's files into one request, or say what stops this run going to the cloud. */
export async function buildRequest(options: {
  project: string;
  checklist: string;
  connection: Connection;
  url?: string;
  maxSteps?: number;
}): Promise<RunRequest> {
  const { checklist, connection } = options;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(checklist)) {
    throw new Error(`"${checklist}" is not a checklist slug (checklists/<slug>.json).`);
  }
  const root = sdDir(options.project);
  const read = <S extends Parameters<typeof readJson>[1]>(path: string, schema: S) =>
    readJson(join(root, path), schema, `.aictors/${path}`);
  const config = await read('aictors.json', ConfigSchema);
  const definition = await read(`checklists/${checklist}.json`, ChecklistSchema);
  const actor = await read(`actors/${definition.actor}.json`, ActorSchema);
  const parsed = RunRequestSchema.safeParse({
    checklist,
    definition,
    actor,
    // Not `local_base_url`: the cloud tests the public address.
    base_url: options.url,
    safety: config.safety,
    model_screenshots: config.model_screenshots,
    connection: {
      provider: connection.provider,
      model: connection.model,
      base_url: connection.baseUrl,
      api_key: connection.apiKey,
    },
    max_steps: options.maxSteps,
  });
  if (!parsed.success) throw new Error(describeIssues('Cloud run', parsed.error));
  return parsed.data;
}

export class CloudClient {
  private readonly service: CloudService;
  private readonly fetchFn: typeof fetch;

  constructor(service: CloudService, fetchFn: typeof fetch = fetch) {
    this.service = service;
    this.fetchFn = fetchFn;
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    const res = await this.fetchFn(`${this.service.url}/v1/runs${path}`, {
      ...init,
      // A redirect would carry the token, and the model key, somewhere else.
      redirect: 'error',
      headers: { ...init.headers, authorization: `Bearer ${this.service.token}` },
    });
    if (res.ok) return res;
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new CloudError(body?.error ?? `The cloud service answered ${res.status}.`, res.status);
  }

  async start(request: RunRequest): Promise<CloudRun> {
    const res = await this.call('', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
    });
    return CloudRunSchema.parse(await res.json());
  }

  async get(id: string): Promise<CloudRun> {
    return CloudRunSchema.parse(await (await this.call(`/${id}`)).json());
  }

  async stop(id: string): Promise<void> {
    await this.call(`/${id}/stop`, { method: 'POST' });
  }

  async file(id: string, path: string): Promise<Uint8Array> {
    return new Uint8Array(await (await this.call(`/${id}/files/${path}`)).arrayBuffer());
  }

  /** Poll until the run is over. A few failed polls in a row are ridden out. */
  async follow(
    id: string,
    onProgress: (run: CloudRun) => void = () => {},
    pollMs = 3_000
  ): Promise<CloudRun> {
    for (let misses = 0; ;) {
      try {
        const run = await this.get(id);
        misses = 0;
        onProgress(run);
        if (isOver(run.status)) return run;
      } catch (err) {
        const refused = err instanceof CloudError && err.status < 500 && err.status !== 429;
        if (refused || ++misses >= 10) throw err;
      }
      await new Promise((ok) => setTimeout(ok, pollMs));
    }
  }
}

export class CloudError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/**
 * Write a finished run's files to `.aictors/runs/<id>/`, and return the folder
 * name, or null when it left none. The folder is named here, in this
 * computer's time, so it sorts among the local runs.
 */
export async function saveCloudRun(
  client: CloudClient,
  project: string,
  cloudRun: CloudRun
): Promise<string | null> {
  const files = (cloudRun.files ?? []).filter((f) => RUN_FILE.test(f));
  if (!files.includes('run.json')) return null;
  const run = RunSchema.parse(
    JSON.parse(new TextDecoder().decode(await client.file(cloudRun.id, 'run.json')))
  );
  const runs = join(sdDir(project), 'runs');
  await mkdir(runs, { recursive: true });
  const base = `${stamp(new Date(cloudRun.created_at))}-${cloudRun.checklist}`;
  let id = base;
  for (let n = 2; ; n++) {
    try {
      await mkdir(join(runs, id));
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      id = `${base}-${n}`;
    }
  }
  for (const file of files) {
    if (file === 'run.json') continue;
    await writeFileAtomic(join(runs, id, file), await client.file(cloudRun.id, file));
  }
  // Last, so a folder with a run.json is a whole run. A run cut off with its
  // container still says `running`: the service knows better.
  const { pid: _pid, ...rest } = run;
  await writeJsonAtomic(join(runs, id, 'run.json'), {
    ...rest,
    id,
    status: isOver(cloudRun.status) ? cloudRun.status : run.status,
    finished_at: run.finished_at ?? cloudRun.finished_at,
    summary: run.summary ?? cloudRun.error,
  });
  return id;
}

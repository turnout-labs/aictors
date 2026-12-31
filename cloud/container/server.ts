// The runner inside the container: one HTTP server, one run, then the
// container is destroyed. It drives the same LocalSession and model loop as
// `aictors run`, so a cloud run writes the same files and is scored by the
// same code. The Durable Object (cloud/src/run-container.ts) starts it, polls
// it and copies its files to R2.
//
// The page under test runs in a browser beside this server, so every request
// needs the secret the Durable Object made for this container.

import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdtemp, readdir, readFile, stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  MAX_REQUEST_BYTES,
  RUN_FILE,
  type RunnerStatus,
  type RunRequest,
} from '../../src/cloud-protocol.ts';
import { readRun, sdDir, writeFileAtomic, writeJsonAtomic } from '../../src/files.ts';
import { type Launch, LocalSession } from '../../src/run.ts';
import { startStandaloneRun } from '../../src/runner.ts';
import type { UiServer } from '../../src/ui-server.ts';

export const SECRET_HEADER = 'x-aictors-runner';

/** Nobody can open a viewer in here, so none is started. */
const NO_VIEWER: UiServer = {
  port: 0,
  token: '',
  link: () => 'the cloud service',
  close: async () => {},
};

class Job {
  private root = '';
  private runId: string | null = null;
  private stopWanted = false;
  private state: Omit<RunnerStatus, 'files'> = {
    done: false,
    status: null,
    outcome: null,
    error: null,
    last: null,
    steps: 0,
  };

  async run(id: string, request: RunRequest, launch?: Launch): Promise<void> {
    let session: LocalSession | undefined;
    try {
      const project = await mkdtemp(join(tmpdir(), 'aictors-cloud-'));
      this.root = sdDir(project);
      const { definition, connection } = request;
      await writeJsonAtomic(join(this.root, 'aictors.json'), {
        format: 'aictors/1',
        local_base_url: request.base_url ?? null,
        headless: true,
        model_screenshots: request.model_screenshots,
        safety: request.safety,
      });
      await writeJsonAtomic(join(this.root, 'actors', `${definition.actor}.json`), request.actor);
      await writeJsonAtomic(join(this.root, 'checklists', `${request.checklist}.json`), definition);
      session = new LocalSession({
        project,
        launch,
        ui: NO_VIEWER,
        runner: {
          kind: 'cloud',
          run_id: id,
          model: { provider: connection.provider, id: connection.model },
        },
      });
      const started = await startStandaloneRun({
        session,
        connection: {
          provider: connection.provider,
          model: connection.model,
          baseUrl: connection.base_url.replace(/\/+$/, ''),
          apiKey: connection.api_key,
          keySource: 'none',
        },
        checklist: request.checklist,
        limits: request.max_steps ? { maxSteps: request.max_steps } : undefined,
        onProgress: (p) => {
          this.state.last = p.last.split('\n')[0]!.slice(0, 200);
          this.state.steps = p.usage.steps;
        },
      });
      this.runId = started.runId;
      if (this.stopWanted) await this.stop();
      await started.done;
      const entry = await readRun(this.root, started.runId);
      if (!entry || !('run' in entry)) throw new Error('The run left no result.');
      const { run } = entry;
      const failed = run.status !== 'completed' && run.status !== 'stopped';
      this.state.status = failed ? 'failed' : (run.status as 'completed' | 'stopped');
      this.state.outcome = run.score?.outcome ?? null;
      this.state.error = failed ? run.summary : null;
    } catch (err) {
      this.state.status = 'failed';
      this.state.error = (err as Error).message;
    } finally {
      await session?.close().catch(() => {});
      this.state.done = true;
    }
  }

  /** The same flag the viewer's Stop writes: the run ends at its next step. */
  async stop(): Promise<void> {
    this.stopWanted = true;
    if (this.runId) await writeFileAtomic(join(this.root, '.live', 'stop'), this.runId);
  }

  async status(): Promise<RunnerStatus> {
    // Copied first: once this says done, the files listed after it are final.
    const state = { ...this.state };
    return { ...state, files: await this.files() };
  }

  /** The run's folder, found on disk: files exist before startStandaloneRun returns its id. */
  private async dir(): Promise<string | null> {
    if (!this.root) return null;
    const runs = join(this.root, 'runs');
    const [id] = await readdir(runs).catch(() => []);
    return id ? join(runs, id) : null;
  }

  private async files(): Promise<RunnerStatus['files']> {
    const dir = await this.dir();
    if (!dir) return [];
    const names = await readdir(dir, { recursive: true });
    const files = await Promise.all(
      names
        .filter((path) => RUN_FILE.test(path))
        .map(async (path) => {
          const info = await stat(join(dir, path)).catch(() => null);
          return info && { path, version: `${info.size}-${info.mtimeMs}` };
        })
    );
    return files.filter((f) => f !== null);
  }

  async read(path: string): Promise<Buffer | null> {
    const dir = RUN_FILE.test(path) ? await this.dir() : null;
    return dir ? readFile(join(dir, path)).catch(() => null) : null;
  }
}

const digest = (text: string) => createHash('sha256').update(text).digest();

export function createRunner(options: { secret: string; launch?: Launch }): {
  server: Server;
  stop(): Promise<void>;
} {
  if (!options.secret) throw new Error('The runner needs a secret.');
  const secret = digest(options.secret);
  const job = new Job();
  let taken = false;

  const server = createServer((req, res) => {
    const answer = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    void (async () => {
      if (!timingSafeEqual(digest(String(req.headers[SECRET_HEADER] ?? '')), secret)) {
        return answer(403, { error: 'Forbidden' });
      }
      const { pathname } = new URL(req.url ?? '/', 'http://runner');
      const route = `${req.method} ${pathname}`;
      if (route === 'GET /health') return answer(200, { ok: true });
      if (route === 'GET /status') return answer(200, await job.status());
      if (route === 'POST /stop') {
        await job.stop();
        return answer(202, { ok: true });
      }
      if (route === 'POST /run') {
        if (taken) return answer(409, { error: 'This runner already has a run.' });
        taken = true;
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > MAX_REQUEST_BYTES * 2) return answer(413, { error: 'Too large' });
        }
        // The Worker validated it, with the schema both share.
        const { id, request } = JSON.parse(raw) as { id: string; request: RunRequest };
        void job.run(id, request, options.launch);
        return answer(202, { ok: true });
      }
      if (req.method === 'GET' && pathname.startsWith('/files/')) {
        const file = await job.read(pathname.slice('/files/'.length));
        if (!file) return answer(404, { error: 'No such file' });
        res.writeHead(200, { 'content-type': 'application/octet-stream' });
        return res.end(file);
      }
      return answer(404, { error: 'Not found' });
    })().catch((err: Error) => {
      if (!res.headersSent) answer(500, { error: err.message });
      else res.destroy();
    });
  });
  return { server, stop: () => job.stop() };
}

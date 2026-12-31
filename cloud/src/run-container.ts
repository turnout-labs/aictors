// One Durable Object, and one container, per run. It starts the container,
// hands it the request, then wakes on an alarm every few seconds to copy new
// files to R2 and progress to D1. When the run is over, however it ends, it
// settles the D1 row and destroys the container.
//
// The request carries the person's model key. It passes through memory to the
// container and is never written to storage, D1, R2 or a log.

import { DurableObject } from 'cloudflare:workers';

import { type CloudStatus, RUN_FILE, type RunnerStatus } from '../../src/cloud-protocol.ts';
import type { Env } from './env.ts';

const START_TIMEOUT_MS = 90_000;
const REQUEST_TIMEOUT_MS = 20_000;
/** How long a run past its limit has to stop by itself. */
const STOP_GRACE_MS = 3 * 60_000;
/** The container outlives a restart of this object by this much. */
const INACTIVITY_MS = 5 * 60_000;
const MAX_MISSES = 5;
/** Files copied per wake-up, well under a Worker's subrequest limit. */
const FILES_PER_POLL = 50;

type Job = {
  id: string;
  workspace: string;
  secret: string;
  startedAt: number;
  /** Whether the container accepted the request. */
  accepted: boolean;
  stopSent: boolean;
  misses: number;
  /** The version of each file already in R2. */
  copied: Record<string, string>;
};

type Ending = {
  status: Extract<CloudStatus, 'completed' | 'stopped' | 'failed'>;
  outcome: string | null;
  error: string | null;
};
const failed = (error: string): Ending => ({ status: 'failed', outcome: null, error });

export class RunContainer extends DurableObject<Env> {
  protected pollMs = 3_000;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    if (ctx.container?.running) {
      void ctx.blockConcurrencyWhile(() => ctx.container!.setInactivityTimeout(INACTIVITY_MS));
    }
  }

  // The container itself, in three methods that the tests replace.

  protected async boot(secret: string): Promise<void> {
    const container = this.ctx.container!;
    container.start({ enableInternet: true, env: { RUNNER_SECRET: secret } });
    // A container that dies is noticed by the next poll. Unwatched, it is an unhandled rejection.
    this.ctx.waitUntil(container.monitor().catch(() => {}));
    await container.setInactivityTimeout(INACTIVITY_MS);
  }

  protected request(url: string, init: RequestInit): Promise<Response> {
    return this.ctx.container!.getTcpPort(8080).fetch(url, init);
  }

  protected async destroy(): Promise<void> {
    if (this.ctx.container?.running) await this.ctx.container.destroy();
  }

  private async call(job: Job, path: string, init: RequestInit = {}): Promise<Response> {
    const res = await this.request(`http://runner${path}`, {
      ...init,
      headers: { 'x-aictors-runner': job.secret },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`The runner answered ${res.status} to ${path}.`);
    return res;
  }

  private async save(job: Job): Promise<void> {
    await this.ctx.storage.put('job', job);
  }

  /** Boot the container and hand it the request. Returns why it could not, or null. */
  async start(id: string, workspace: string, request: string): Promise<string | null> {
    const job: Job = {
      id,
      workspace,
      secret: crypto.randomUUID() + crypto.randomUUID(),
      startedAt: Date.now(),
      accepted: false,
      stopSent: false,
      misses: 0,
      copied: {},
    };
    await this.save(job);
    // If this object is lost before the container takes the request, this settles the run.
    await this.ctx.storage.setAlarm(job.startedAt + START_TIMEOUT_MS + 30_000);
    try {
      await this.boot(job.secret);
      await this.ready(job);
      await this.call(job, '/run', {
        method: 'POST',
        body: `{"id":${JSON.stringify(id)},"request":${request}}`,
      });
    } catch (err) {
      console.error('A container did not start', id, (err as Error).message);
      const error = 'The cloud browser did not start. Try again in a minute.';
      await this.finish(job, failed(error));
      return error;
    }
    job.accepted = true;
    await this.save(job);
    await this.env.DB.prepare(`UPDATE runs SET status = 'running' WHERE id = ?`).bind(id).run();
    await this.ctx.storage.setAlarm(Date.now() + this.pollMs);
    return null;
  }

  private async ready(job: Job): Promise<void> {
    const deadline = job.startedAt + START_TIMEOUT_MS;
    for (;;) {
      try {
        await (await this.call(job, '/health')).body?.cancel();
        return;
      } catch (err) {
        if (Date.now() > deadline) throw err;
        await new Promise((ok) => setTimeout(ok, 300));
      }
    }
  }

  async stop(): Promise<void> {
    const job = await this.ctx.storage.get<Job>('job');
    if (job?.accepted) await this.call(job, '/stop', { method: 'POST' });
  }

  override async alarm(): Promise<void> {
    const job = await this.ctx.storage.get<Job>('job');
    if (!job) return;
    // Set first, so that nothing thrown below can leave a run with nobody watching it.
    await this.ctx.storage.setAlarm(Date.now() + this.pollMs);
    if (!job.accepted) {
      return this.finish(job, failed('The cloud browser did not start.'));
    }
    let ending: Ending | null;
    try {
      ending = await this.poll(job);
      job.misses = 0;
    } catch (err) {
      job.misses += 1;
      console.warn('A poll failed', job.id, job.misses, (err as Error).message);
      ending =
        job.misses >= MAX_MISSES
          ? failed('The cloud browser stopped before the run finished.')
          : null;
    }
    if (ending) return this.finish(job, ending);
    await this.save(job);
  }

  /** Copy what is new. Returns how the run ended, once it has and every file is copied. */
  private async poll(job: Job): Promise<Ending | null> {
    const limit = job.startedAt + Number(this.env.MAX_RUN_MINUTES) * 60_000;
    const tooLong = `The run was stopped at its limit of ${this.env.MAX_RUN_MINUTES} minutes.`;
    if (Date.now() > limit + STOP_GRACE_MS) return failed(tooLong);

    const status = await (await this.call(job, '/status')).json<RunnerStatus>();
    const changed = status.files.filter(
      (f) => RUN_FILE.test(f.path) && job.copied[f.path] !== f.version
    );
    for (const file of changed.slice(0, FILES_PER_POLL)) {
      const body = await (await this.call(job, `/files/${file.path}`)).arrayBuffer();
      await this.env.RESULTS.put(`${job.workspace}/${job.id}/${file.path}`, body);
      job.copied[file.path] = file.version;
    }
    await this.env.DB.prepare(`UPDATE runs SET last = ?, steps = ? WHERE id = ?`)
      .bind(status.last, status.steps, job.id)
      .run();
    if (status.done) {
      if (changed.length > FILES_PER_POLL) return null;
      return {
        status: status.status ?? 'failed',
        outcome: status.outcome,
        error: status.error ?? (job.stopSent && status.status === 'stopped' ? tooLong : null),
      };
    }
    if (Date.now() > limit && !job.stopSent) {
      await this.call(job, '/stop', { method: 'POST' });
      job.stopSent = true;
    }
    return null;
  }

  /** Safe to repeat: the alarm stays set until every part of it has worked. */
  private async finish(job: Job, ending: Ending): Promise<void> {
    await this.env.DB.prepare(
      `UPDATE runs SET status = ?, outcome = ?, error = ?, finished_at = ?
       WHERE id = ? AND status IN ('starting', 'running')`
    )
      .bind(ending.status, ending.outcome, ending.error, new Date().toISOString(), job.id)
      .run();
    await this.destroy();
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}

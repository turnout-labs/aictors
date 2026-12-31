// `aictors run <checklist> --cloud`: the checklist and its actor go to Backsaw,
// which runs them in a browser of its own on the project's plan, and the results
// come back to `.aictors/runs/`, where the viewer and Studio show them like any
// other run.
//
// Policy line: this talks to Backsaw and never to a model, and sends no model
// connection. Only the CLI imports it; the MCP server never does
// (test/no-model.test.ts).

import { isPrivateHost } from '@stuntkit/browser-toolset/executor';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';

import { type Backsaw, BacksawError, jsonOf, plain, SignInNeeded } from './backsaw.ts';
import {
  ActorSchema,
  type Checklist,
  ChecklistSchema,
  ConfigSchema,
  FIX_MAX_LENGTH,
  readJson,
  type Run,
  RunSchema,
  sdDir,
  tallyRun,
  toFixLine,
  writeFileAtomic,
  writeJsonAtomic,
} from './files.ts';
import { newRunDir, rebase } from './run.ts';

const POLL_MS = 3_000;
/** How long nothing may answer before following a run is given up. */
const PATIENCE_MS = 2 * 60_000;

/** Only what this side acts on. The rest of a run is in the files. */
const CloudRunSchema = z.object({
  id: z.string().regex(/^[\w-]{1,100}$/),
  state: z.enum(['starting', 'running', 'done', 'failed', 'cancelled']),
  outcome: z.string().nullish(),
  /** Why a run failed, in a sentence. */
  error: z.string().nullish(),
  /** The project it runs in: later calls name it. */
  project: z.string().nullish(),
  minutes: z.number().nullish(),
  /** Where to see it in Backsaw. */
  page: z.string().nullish(),
  files: z.array(z.string()).nullish(),
});
export type CloudRun = z.infer<typeof CloudRunSchema>;
const isOver = (run: CloudRun) => run.state !== 'starting' && run.state !== 'running';

const pageOf = (run: CloudRun): string | undefined => {
  const url = URL.parse(run.page ?? '');
  return url && /^https?:$/.test(url.protocol) ? url.href : undefined;
};

export type CloudRequest = {
  slug: string;
  checklist: Omit<Checklist, 'cloud'>;
  actor: Record<string, unknown>;
  url: string;
  max_steps?: number;
  project?: string;
};

/** Read and check the project's files, or say what stops this run before anything is sent. */
export async function buildRequest(options: {
  project: string;
  checklist: string;
  url?: string;
  maxSteps?: number;
  backsawProject?: string;
}): Promise<CloudRequest> {
  const { checklist: slug, maxSteps, backsawProject } = options;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
    throw new Error(`"${slug}" is not a checklist slug (checklists/<slug>.json).`);
  }
  if (maxSteps !== undefined && !(Number.isInteger(maxSteps) && maxSteps > 0)) {
    throw new Error('--max-steps must be a whole number of 1 or more.');
  }
  if (backsawProject !== undefined && !/^[\w-]{1,100}$/.test(backsawProject)) {
    throw new Error("--project takes the project's id, as it is in its Backsaw address.");
  }
  const root = sdDir(options.project);
  const read = <S extends z.ZodType>(path: string, schema: S) =>
    readJson(join(root, path), schema, `.aictors/${path}`);
  await read('aictors.json', ConfigSchema);
  const { cloud: _ids, ...checklist } = await read(`checklists/${slug}.json`, ChecklistSchema);
  const {
    cloud: _actorIds,
    persist_login,
    ...actor
  } = await read(`actors/${checklist.actor}.json`, ActorSchema);
  if (persist_login) {
    throw new Error(
      `.aictors/actors/${checklist.actor}.json: persist_login keeps this actor's login on this computer, which a cloud run does not have. Run it without --cloud, or with another actor.`
    );
  }
  if (options.url !== undefined && !/^https?:$/.test(URL.parse(options.url)?.protocol ?? '')) {
    throw new Error('--url must be a web address, such as https://preview.example.com.');
  }
  const url = rebase(checklist.url, options.url);
  const { protocol, hostname, username, password } = new URL(url);
  if (isPrivateHost(hostname) || !/[.:]/.test(hostname) || hostname.endsWith('.local')) {
    throw new Error(
      `A cloud run cannot reach ${hostname}: it needs a public address. Give one with --url, or run the checklist on this computer without --cloud.`
    );
  }
  if (protocol !== 'https:') {
    throw new Error(
      `A cloud run opens https:// addresses only, not ${new URL(url).origin}. Give one with --url.`
    );
  }
  if (username || password) {
    throw new Error('A cloud run cannot open an address with a user name or password in it.');
  }
  return {
    slug,
    checklist,
    actor,
    url,
    ...(maxSteps ? { max_steps: maxSteps } : {}),
    ...(backsawProject ? { project: backsawProject } : {}),
  };
}

const readCloudRun = (answer: Parameters<typeof jsonOf>[0]): CloudRun => {
  const parsed = CloudRunSchema.safeParse(jsonOf(answer));
  if (parsed.success) return parsed.data;
  throw new Error('Backsaw answered with something this version of Aictors cannot read.');
};

/** One hosted run's calls. */
class HostedRun {
  private readonly backsaw: Backsaw;
  private readonly pollMs: number;
  private readonly patienceMs: number;
  private readonly project: string | undefined;
  readonly id: string;

  constructor(
    backsaw: Backsaw,
    run: CloudRun,
    options: { project?: string; pollMs: number; patienceMs: number }
  ) {
    this.backsaw = backsaw;
    this.id = run.id;
    // The project the start answered, by name: a run is only found in its own.
    this.project = run.project ?? options.project;
    this.pollMs = options.pollMs;
    this.patienceMs = options.patienceMs;
  }

  private call(path = '', method = 'GET') {
    const query = this.project ? `?${new URLSearchParams({ project: this.project })}` : '';
    return this.backsaw.api(`checklist-runs/${this.id}${path}${query}`, { method });
  }

  /** Ask until answered: a dropped connection or a busy service is ridden out for a while. */
  private async patiently<T>(ask: () => Promise<T>): Promise<T> {
    for (let since: number | undefined; ;) {
      try {
        return await ask();
      } catch (err) {
        if (!(err instanceof BacksawError && err.passing)) throw err;
        since ??= Date.now();
        if (Date.now() - since >= this.patienceMs) throw err;
      }
      await sleep(this.pollMs);
    }
  }

  file(path: string): Promise<Uint8Array> {
    return this.patiently(async () => (await this.call(`/files/${path}`)).body);
  }

  /** Until it is over. When `stop` fires, the run is told to stop and followed to its end. */
  async follow(stop: AbortSignal | undefined, onState: (run: CloudRun) => void): Promise<CloudRun> {
    let told = false;
    for (let state = ''; ;) {
      if (stop?.aborted && !told) {
        told = await this.call('/stop', 'POST').then(
          () => true,
          // Refused is told too: it is over already. No answer is asked again next time round.
          (err: unknown) => !(err instanceof BacksawError && err.passing)
        );
      }
      const run = await this.patiently(async () => readCloudRun(await this.call()));
      if (isOver(run)) return run;
      if (run.state !== state) onState(run);
      state = run.state;
      // Woken by the stop, so it is passed on at once.
      const wake = stop?.aborted ? undefined : stop;
      await sleep(this.pollMs, undefined, { signal: wake }).catch(() => {});
    }
  }
}

const STATUS_OF = { done: 'completed', failed: 'failed', cancelled: 'stopped' } as const;

/**
 * Write a finished run to a new folder in `.aictors/runs/` and return it, or null
 * when the run left no results. Every file is fetched first, and `run.json` is
 * written last, so a folder with one is a whole run.
 */
async function save(options: {
  project: string;
  request: CloudRequest;
  hosted: HostedRun;
  run: CloudRun;
  startedAt: Date;
}): Promise<Run | null> {
  const { request, hosted, run } = options;
  const files = new Set(run.files ?? []);
  if (!files.has('run.json')) return null;
  const parse = (bytes: Uint8Array): unknown => jsonOf({ ok: true, status: 200, body: bytes });
  const parsed = RunSchema.safeParse(parse(await hosted.file('run.json')));
  if (!parsed.success) throw new Error('The results are in a form this version cannot read.');

  // The only names written: these two, and a picture for each of this checklist's
  // own checks. Whatever else the list holds is left where it is.
  const missing = (err: unknown) => {
    if (err instanceof BacksawError && err.status === 404) return null;
    throw err;
  };
  const activity = files.has('activity.jsonl')
    ? await hosted.file('activity.jsonl').catch(missing)
    : null;
  const shots = new Map<string, Uint8Array>();
  for (const { key } of request.checklist.checks) {
    const path = `shots/${key}.png`;
    const png = files.has(path) ? await hosted.file(path).catch(missing) : null;
    if (png) shots.set(path, png);
  }

  const [id, dir] = await newRunDir(
    sdDir(options.project),
    'runs',
    request.slug,
    options.startedAt
  );
  for (const [path, png] of shots) await writeFileAtomic(join(dir, path), png);
  if (activity) await writeFileAtomic(join(dir, 'activity.jsonl'), activityLines(activity));
  const { pid: _pid, ...rest } = parsed.data;
  const state = run.state as keyof typeof STATUS_OF;
  const local: Run = {
    ...rest,
    id,
    runner: { ...rest.runner, kind: 'cloud', run_id: run.id, url: pageOf(run) },
    // Backsaw knows how it ended: a run cut off still says `running` in its own file.
    status: state === 'done' && rest.status !== 'running' ? rest.status : STATUS_OF[state],
    url: request.url,
    finished_at: rest.finished_at ?? new Date().toISOString(),
    // By this project's names, as a local run would have them.
    checklist: request.slug,
    actor: request.checklist.actor,
    checklist_snapshot: request.checklist,
    results: rest.results.map(({ screenshot, ...result }) =>
      screenshot && shots.has(screenshot) ? { ...result, screenshot } : result
    ),
    summary: rest.summary ?? (run.error ? plain(run.error) : null),
    cloud: null,
  };
  await writeJsonAtomic(join(dir, 'run.json'), local);
  return local;
}

const ActivitySchema = z.looseObject({ at: z.string(), tool: z.string(), text: z.string() });

/** The steps, without the names of step pictures: a cloud run does not send those back. */
function activityLines(bytes: Uint8Array): string {
  return new TextDecoder()
    .decode(bytes)
    .split('\n')
    .map((line) =>
      ActivitySchema.safeParse(
        jsonOf({ ok: true, status: 200, body: new TextEncoder().encode(line) })
      )
    )
    .flatMap((line) =>
      line.success ? [`${JSON.stringify({ ...line.data, shot: undefined })}\n`] : []
    )
    .join('');
}

const STATE_LINE: Partial<Record<CloudRun['state'], string>> = {
  starting: '  Starting a browser',
  running: '  The actor is at work',
};

/** Start, follow and save one cloud run. `passed` only when the checklist did. */
export async function runCloud(options: {
  project: string;
  request: CloudRequest;
  backsaw: Backsaw;
  /** Progress, for stderr. */
  say: (line: string) => void;
  /** Signs in when there is no sign-in. Left out where nobody can. */
  signIn?: () => Promise<void>;
  /** Fires to stop the run; its results are still collected. */
  stop?: AbortSignal;
  onStart?: (page: string | undefined) => void;
  pollMs?: number;
  patienceMs?: number;
}): Promise<{ passed: boolean; report: string }> {
  const { backsaw, request, say } = options;
  const start = async () => {
    const query = request.project ? `?${new URLSearchParams({ project: request.project })}` : '';
    const answer = await backsaw
      .api(`checklist-runs${query}`, { method: 'POST', json: request })
      .catch((err: unknown) => {
        // Not tried again: it may have started, and a second would use the plan twice.
        if (err instanceof BacksawError && err.status === 0) {
          throw new Error(
            `${err.message} If the run did start, it is on the project's page there.`
          );
        }
        throw err;
      });
    return readCloudRun(answer);
  };
  const startedAt = new Date();
  const first = await start().catch(async (err: unknown) => {
    // Nothing has started: the service takes no run without a sign-in.
    if (!(err instanceof SignInNeeded) || !options.signIn) throw err;
    await options.signIn();
    return start();
  });
  const page = pageOf(first);
  options.onStart?.(page);
  say(`Run started in Backsaw${page ? `: ${page}` : ''}`);
  const hosted = new HostedRun(backsaw, first, {
    project: request.project,
    pollMs: options.pollMs ?? POLL_MS,
    patienceMs: options.patienceMs ?? PATIENCE_MS,
  });

  const seeThere = page ? ` See it at ${page}` : '';
  let run: CloudRun;
  try {
    run = await hosted.follow(options.stop, (r) => say(STATE_LINE[r.state]!));
  } catch (err) {
    throw new Error(`${(err as Error).message} The run may still be going.${seeThere}`, {
      cause: err,
    });
  }
  let saved: Run | null;
  try {
    saved = await save({ project: options.project, request, hosted, run, startedAt });
  } catch (err) {
    throw new Error(`The run ended, but was not saved: ${(err as Error).message}${seeThere}`, {
      cause: err,
    });
  }
  const outcome = run.state === 'done' ? (run.outcome ?? 'inconclusive') : saved?.status;
  const minutes =
    run.minutes != null
      ? ` It used ${run.minutes} browser minute${run.minutes === 1 ? '' : 's'}.`
      : '';
  const why = run.error ? ` ${plain(run.error)}` : '';
  if (!saved) {
    const ended = run.state === 'cancelled' ? 'was stopped' : 'ended';
    return {
      passed: false,
      report: `The run ${ended} without results.${why}${minutes}${seeThere}`,
    };
  }
  const tally = tallyRun(saved);
  const lines = (status: string, title: string) => {
    const of = saved.results.filter((r) => r.status === status);
    return of.length
      ? `${title}:\n${of.map((r) => `- [${plain(r.check)}] ${plain(r.evidence, 2_000)}`).join('\n')}`
      : '';
  };
  const toFix = saved.results.filter((r) => r.status === 'failed');
  return {
    passed: run.state === 'done' && run.outcome === 'passed',
    report: [
      `Run ${saved.id}: ${plain(outcome ?? '')}. ${tally.passed}/${tally.total} checks passed.${why}${minutes}`,
      toFix.length
        ? `To fix:\n${toFix
            .map((r) =>
              toFixLine({
                check: plain(r.check),
                evidence: plain(r.evidence, 2_000),
                fix: (r.fix && plain(r.fix, FIX_MAX_LENGTH)) || undefined,
              })
            )
            .join('\n')}`
        : '',
      lines('error', 'Not judged'),
      `Report: .aictors/runs/${saved.id}/ (open it with \`npx aictors studio\`)${page ? `, or ${page}` : ''}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
  };
}

#!/usr/bin/env node
// aictors studio [dir] | run <checklist> | interview <interview> | login |
//         logout | whoami | knowledge [query] | mcp | view [dir] | doctor
//
// `mcp` is what Claude Code starts: the person's session is the model and the
// tools make no model calls. Everything else here is the standalone Studio,
// which runs on a connection the person configures, never a Claude plan, but for
// `run --cloud`, which Backsaw runs on the plan of the person signed in to it.

import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import type { Account } from './account.ts';
import { MIN_NODE, nodeSupported } from './doctor.ts';
import type { InterviewRun } from './files.ts';
import { projectDir } from './files.ts';
import type { Progress } from './runner.ts';

const USAGE = `Usage: aictors [command]

  studio [dir]          Open Aictors Studio for a project (the default in a terminal)
  run <checklist>       Run a checklist on your own model connection
  run <checklist> --cloud
                        Run it in a browser hosted by Backsaw instead (--url, --project, --max-steps)
  interview <interview> Run an interview on your own model connection
  login, logout         Sign in to Backsaw for cloud runs, or out again
  whoami                Say whether you are signed in, and which Backsaw projects that reaches
  knowledge [query]     Say what actors can look up in this project, or search it
  mcp                   Serve the local browser and run tools over stdio (your agent starts this)
  view [dir]            Open the read-only viewer over a project's .aictors/ folder
  doctor                Check Node, Chrome, the viewer port, how local runs are billed and your sign-in

Studio runs use your own Anthropic API key or OpenAI-compatible endpoint, never a Claude plan.
Cloud runs use your Backsaw plan instead, and need a paid one (a trial counts).`;

async function view(dir: string | undefined): Promise<void> {
  const { startUi } = await import('./ui-server.ts');
  const base = resolve(dir ?? projectDir());
  const root = existsSync(join(base, '.aictors')) ? join(base, '.aictors') : base;
  const ui = await startUi({ root });
  console.log(`Aictors viewer for ${root}\n\n  ${ui.link()}\n\nCtrl+C to stop.`);
  process.on('SIGINT', () => ui.close().then(() => process.exit(0)));
}

async function studio(dir: string | undefined, flags: { port?: string; open: boolean }) {
  const { startStudio } = await import('./studio.ts');
  const project = resolve(dir ?? projectDir());
  const app = await startStudio({ project, port: flags.port ? Number(flags.port) : undefined });
  const link = app.link();
  console.log(`Aictors Studio for ${project}\n\n  ${link}\n\nCtrl+C to stop.`);
  if (flags.open) (await import('./open-browser.ts')).openBrowser(link);
  let closing: Promise<void> | undefined;
  const shutdown = () => (closing ??= app.close().finally(() => process.exit(0)));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

/** A checklist or an interview on the person's own model connection. */
async function run(
  kind: 'run' | 'interview',
  name: string | undefined,
  flags: { resume: boolean; 'max-steps'?: string }
): Promise<void> {
  if (!name) {
    throw new Error(
      kind === 'run'
        ? 'Name a checklist: aictors run <checklist>.'
        : 'Name an interview: aictors interview <interview>.'
    );
  }
  const project = resolve(projectDir());
  const { readInterviewRun, readRun, sdDir } = await import('./files.ts');
  const { resolveConnection } = await import('./credentials.ts');
  const connection = await resolveConnection();
  if (!connection || (!connection.apiKey && connection.provider === 'anthropic')) {
    throw new Error(
      'No model connection: set ANTHROPIC_API_KEY, or set one up in `aictors studio` (Settings).'
    );
  }
  const { LocalSession } = await import('./run.ts');
  const { startStandaloneInterview, startStandaloneRun } = await import('./runner.ts');
  const session = new LocalSession({
    project,
    runner: { model: { provider: connection.provider, id: connection.model } },
  });
  process.on('SIGINT', () => void session.close().finally(() => process.exit(130)));
  const options = {
    session,
    connection,
    resume: flags.resume,
    limits: flags['max-steps'] ? { maxSteps: Number(flags['max-steps']) } : undefined,
    onProgress: (p: Progress) => console.error(`  ${p.last.split('\n')[0]!.slice(0, 120)}`),
  };
  const started =
    kind === 'run'
      ? await startStandaloneRun({ ...options, checklist: name })
      : await startStandaloneInterview({ ...options, interview: name });
  console.error(
    kind === 'run'
      ? `Run ${started.runId} started on ${connection.model}. Watch it or stop it at ${await session.openUi(`/runs/${started.runId}`)}`
      : `Interview ${started.runId} started on ${connection.model}. Ctrl+C stops it.`
  );
  const runId = started.runId;
  const done = await started.done;
  await session.close();
  const cost = done.usage.cost_usd != null ? `, about $${done.usage.cost_usd.toFixed(2)}` : '';
  console.error(
    `${done.usage.steps} model calls, ${(done.usage.input_tokens + done.usage.output_tokens).toLocaleString('en-GB')} tokens${cost}.`
  );
  // The viewer link closes with this process: point at the Studio instead.
  const report = done.report.replace(
    /http:\/\/127\.0\.0\.1:\d+\/\S*\?t=\S+/g,
    `.aictors/runs/${runId}/ (open it with \`npx aictors studio\`)`
  );
  console.log(report);
  if (kind === 'interview') {
    // An interview has no verdict: it worked when the guide was finished.
    const entry = await readInterviewRun(sdDir(project), runId);
    const finished = entry && 'run' in entry && entry.run.status === 'completed';
    process.exitCode = finished && allAnswered(entry.run) ? 0 : 1;
    return;
  }
  const entry = await readRun(sdDir(project), runId);
  process.exitCode = entry && 'run' in entry && entry.run.score?.outcome === 'passed' ? 0 : 1;
}

const allAnswered = (run: InterviewRun): boolean =>
  run.transcript.length === run.interview_snapshot.sections.reduce((n, s) => n + s.items.length, 0);

/** The projects a sign-in reaches, for the terminal. */
function reaches(status: { projects: string[]; message: string | null }): string {
  if (status.message) return status.message;
  if (!status.projects.length) return 'It reaches no projects yet.';
  return `This computer can reach:\n\n${status.projects.map((p) => `  ${p}`).join('\n')}`;
}

/** Sign in through the browser, or throw in words to show. Ctrl+C leaves. */
async function signIn(account: Account, open: boolean): Promise<void> {
  const { openBrowser } = await import('./open-browser.ts');
  await account.login({ open: open ? openBrowser : () => {}, say: (line) => console.error(line) });
  console.error(`\nSigned in to Backsaw (${new URL(account.origin).host}).`);
}

async function login(open: boolean): Promise<void> {
  const account = (await import('./account.ts')).createAccount();
  const now = await account.status();
  // One that no longer answers is signed in again rather than kept.
  if (now.signed_in && !now.message) {
    console.error(`You are already signed in to Backsaw. ${reaches(now)}`);
    console.error('\nTo use another account, run `aictors logout` first.');
    return;
  }
  await signIn(account, open);
  console.error(reaches(await account.status()));
}

async function whoami(): Promise<void> {
  const status = await (await import('./account.ts')).createAccount().status();
  if (status.signed_in) return console.log(`You are signed in to Backsaw. ${reaches(status)}`);
  console.log(
    `${status.message ?? 'You are not signed in to Backsaw.'}\nRuns on this computer do not need it, only \`aictors run --cloud\`. To sign in, run \`aictors login\`.`
  );
  process.exitCode = 1;
}

/** What knowledge.json lets actors look up, or what a search of it finds. */
async function knowledge(query: string): Promise<void> {
  const { sdDir } = await import('./files.ts');
  const { describeKnowledge, formatRecall, loadKnowledge, readKnowledgeConfig, recall } =
    await import('./knowledge.ts');
  const root = sdDir(resolve(projectDir()));
  const config = await readKnowledgeConfig(root);
  if (!config) {
    throw new Error(
      `Project knowledge is off here. To switch it on, save this as .aictors/knowledge.json, with the actors that may use it:\n\n${JSON.stringify({ format: 'aictors.knowledge/1', include: ['README.md', 'docs/**'], actors: [] }, null, 2)}`
    );
  }
  const loaded = await loadKnowledge(root, config);
  console.log(
    query ? formatRecall(recall(loaded, { query }), { query }) : describeKnowledge(loaded, config)
  );
}

async function runInCloud(
  checklist: string | undefined,
  flags: Record<string, unknown>
): Promise<void> {
  if (!checklist) throw new Error('Name a checklist: aictors run <checklist> --cloud.');
  if (flags.resume) {
    throw new Error('A cloud run cannot be resumed. Leave out --resume to start a new one.');
  }
  const value = (name: string): string | undefined => {
    const given = flags[name];
    if (given === undefined) return undefined;
    if (typeof given !== 'string' || !given) throw new Error(`--${name} needs a value.`);
    return given;
  };
  const { createAccount } = await import('./account.ts');
  const { Backsaw } = await import('./backsaw.ts');
  const { buildRequest, runCloud } = await import('./cloud.ts');
  const project = resolve(projectDir());
  const maxSteps = value('max-steps');
  const request = await buildRequest({
    project,
    checklist,
    url: value('url'),
    backsawProject: value('project'),
    maxSteps: maxSteps === undefined ? undefined : Number(maxSteps),
  });
  const account = createAccount();
  const stop = new AbortController();
  let page: string | undefined;
  let stoppedAt = 0;
  const interrupt = () => {
    if (stop.signal.aborted) {
      // npx passes Ctrl+C on as well as the terminal, so one press can arrive twice.
      if (Date.now() - stoppedAt < 500) return;
      console.error(`Left. The run may still be going${page ? `: ${page}` : '.'}`);
      process.exit(130);
    }
    stoppedAt = Date.now();
    stop.abort();
    console.error(
      'Stopping the run, and saving any results it left. Press Ctrl+C again to leave now.'
    );
  };
  process.on('SIGINT', interrupt);
  const { passed, report } = await runCloud({
    project,
    request,
    backsaw: new Backsaw(account),
    say: (line) => console.error(line),
    stop: stop.signal,
    onStart: (at) => (page = at),
    signIn:
      process.stdin.isTTY && process.stderr.isTTY
        ? async () => {
            // Nothing has started, so here Ctrl+C just leaves.
            process.off('SIGINT', interrupt);
            await signIn(account, !flags['no-open']);
            process.on('SIGINT', interrupt);
          }
        : undefined,
  });
  console.log(report);
  process.exitCode = passed ? 0 : 1;
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  strict: false,
  options: {
    resume: { type: 'boolean', default: false },
    'max-steps': { type: 'string' },
    cloud: { type: 'boolean', default: false },
    url: { type: 'string' },
    project: { type: 'string' },
    port: { type: 'string' },
    'no-open': { type: 'boolean', default: false },
  },
});
const [given, arg] = positionals;
// No command in a terminal opens the Studio; an MCP client always says `mcp`.
const command = given ?? (process.stdin.isTTY && process.stdout.isTTY ? 'studio' : undefined);
// npx does not enforce `engines`, and on an older Node the tools fail later and
// stranger. stderr lands in the MCP client's log.
if (!nodeSupported() && command !== 'doctor') {
  process.stderr.write(
    `Aictors Studio needs Node ${MIN_NODE.join('.')} or later (this is ${process.versions.node}). Update Node, then try again.\n`
  );
  process.exit(1);
}
try {
  if (command === 'mcp') {
    const { serveMcp } = await import('./mcp.ts');
    await serveMcp();
  } else if (command === 'view') {
    await view(arg);
  } else if (command === 'studio') {
    await studio(arg, { port: values.port as string | undefined, open: !values['no-open'] });
  } else if (command === 'run') {
    if (values.cloud) {
      await runInCloud(arg, values);
    } else {
      if (values.url !== undefined || values.project !== undefined) {
        throw new Error('--url and --project are for a cloud run: add --cloud.');
      }
      await run('run', arg, values as { resume: boolean; 'max-steps'?: string });
    }
  } else if (command === 'interview') {
    if (values.cloud || values.url !== undefined || values.project !== undefined) {
      throw new Error(
        'An interview runs on this computer: leave out --cloud, --url and --project.'
      );
    }
    await run('interview', arg, values as { resume: boolean; 'max-steps'?: string });
  } else if (command === 'login') {
    await login(!values['no-open']);
  } else if (command === 'logout') {
    const { createAccount } = await import('./account.ts');
    console.error(await createAccount().signOut());
  } else if (command === 'whoami') {
    await whoami();
  } else if (command === 'knowledge') {
    await knowledge(positionals.slice(1).join(' ').trim());
  } else if (command === 'doctor') {
    const { doctor } = await import('./doctor.ts');
    const { signInLine } = await import('./account.ts');
    const { ok, lines } = await doctor({ account: await signInLine() });
    console.log(lines.join('\n'));
    process.exitCode = ok ? 0 : 1;
  } else {
    console.log(USAGE);
    process.exitCode = command && command !== 'help' && command !== '--help' ? 1 : 0;
  }
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
}

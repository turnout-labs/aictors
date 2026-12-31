#!/usr/bin/env node
// aictors studio [dir] | run <checklist> | mcp | view [dir] | doctor
//         login | logout | whoami
//
// `mcp` is what Claude Code starts: the person's session is the model and the
// tools make no model calls. Everything else here is the standalone Studio,
// which runs on a connection the person configures, never a Claude plan. An
// account is optional: only `login`, `logout` and `whoami` here use one.

import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { MIN_NODE, nodeSupported } from './doctor.ts';
import { projectDir } from './files.ts';

const USAGE = `Usage: aictors [command]

  studio [dir]          Open Aictors Studio for a project (the default in a terminal)
  run <checklist>       Run a checklist on your own model connection
  mcp                   Serve the local browser and run tools over stdio (your agent starts this)
  view [dir]            Open the read-only viewer over a project's .aictors/ folder
  doctor                Check Node, Chrome, the viewer port and how local runs are billed
  login                 Sign in with Backsaw, if you want this computer to reach your projects there
  logout                Sign out, here and at Backsaw
  whoami                Say whether you are signed in, and which projects that reaches

Studio runs use your own Anthropic API key or OpenAI-compatible endpoint, never a Claude plan.
They do not need an account.`;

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

async function run(
  checklist: string | undefined,
  flags: { resume: boolean; 'max-steps'?: string }
): Promise<void> {
  if (!checklist) throw new Error('Name a checklist: aictors run <checklist>.');
  const project = resolve(projectDir());
  const { readRun, sdDir } = await import('./files.ts');
  const { resolveConnection } = await import('./credentials.ts');
  const connection = await resolveConnection();
  if (!connection || (!connection.apiKey && connection.provider === 'anthropic')) {
    throw new Error(
      'No model connection: set ANTHROPIC_API_KEY, or set one up in `aictors studio` (Settings).'
    );
  }
  const { LocalSession } = await import('./run.ts');
  const { startStandaloneRun } = await import('./runner.ts');
  const session = new LocalSession({
    project,
    runner: { model: { provider: connection.provider, id: connection.model } },
  });
  process.on('SIGINT', () => void session.close().finally(() => process.exit(130)));
  const started = await startStandaloneRun({
    session,
    connection,
    checklist,
    resume: flags.resume,
    limits: flags['max-steps'] ? { maxSteps: Number(flags['max-steps']) } : undefined,
    onProgress: (p) => console.error(`  ${p.last.split('\n')[0]!.slice(0, 120)}`),
  });
  console.error(
    `Run ${started.runId} started on ${connection.model}. Watch it or stop it at ${await session.openUi(`/runs/${started.runId}`)}`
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
  const entry = await readRun(sdDir(project), runId);
  process.exitCode = entry && 'run' in entry && entry.run.score?.outcome === 'passed' ? 0 : 1;
}

/** The projects a sign-in reaches, for the terminal. */
function reaches(status: { projects: string[]; message: string | null }): string {
  if (status.message) return status.message;
  if (!status.projects.length) return 'It reaches no projects yet.';
  return `This computer can reach:\n\n${status.projects.map((p) => `  ${p}`).join('\n')}`;
}

async function login(flags: { open: boolean }): Promise<void> {
  const account = (await import('./account.ts')).createAccount();
  const now = await account.status();
  if (now.signed_in) {
    console.log(`You are already signed in with Backsaw. ${reaches(now)}`);
    console.log('\nTo use another account, run `aictors logout` first.');
    return;
  }
  const signIn = await account.signIn();
  process.on('SIGINT', () => {
    signIn.cancel();
    process.exit(130);
  });
  console.log(
    `Sign in with Backsaw in your browser. If it does not open, go to this address on this computer:\n\n  ${signIn.url}\n\nThe connection acts as you: it can do whatever your role on each project allows.\nWaiting for you to approve it. Ctrl+C to cancel.`
  );
  if (flags.open) (await import('./open-browser.ts')).openBrowser(signIn.url);
  const result = await signIn.done;
  if (!result.ok) throw new Error(result.message);
  console.log(`\nYou are signed in with Backsaw. ${reaches(await account.status())}`);
}

async function logout(): Promise<void> {
  const { was, message } = await (await import('./account.ts')).createAccount().signOut();
  console.log(message ?? (was ? 'You are signed out.' : 'You were not signed in.'));
}

async function whoami(): Promise<void> {
  const status = await (await import('./account.ts')).createAccount().status();
  if (status.signed_in) return console.log(`You are signed in with Backsaw. ${reaches(status)}`);
  console.log(
    `${status.message ?? 'You are not signed in.'}\nRuns on this computer do not need an account. To sign in, run \`aictors login\`.`
  );
  process.exitCode = 1;
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  strict: false,
  options: {
    resume: { type: 'boolean', default: false },
    'max-steps': { type: 'string' },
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
    await run(arg, values as { resume: boolean; 'max-steps'?: string });
  } else if (command === 'login') {
    await login({ open: !values['no-open'] });
  } else if (command === 'logout') {
    await logout();
  } else if (command === 'whoami') {
    await whoami();
  } else if (command === 'doctor') {
    const { doctor } = await import('./doctor.ts');
    const { ok, lines } = await doctor();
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

#!/usr/bin/env node
// aictors studio [dir] | run <checklist> | mcp | view [dir] | doctor
//
// `mcp` is what Claude Code starts: the person's session is the model and the
// tools make no model calls. Everything else here is the standalone Studio,
// which runs on a connection the person configures, never a Claude plan.

import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { MIN_NODE, nodeSupported } from './doctor.ts';
import { projectDir } from './files.ts';

const USAGE = `Usage: aictors [command]

  studio [dir]          Open Aictors Studio for a project (the default in a terminal)
  run <checklist>       Run a checklist on your own model connection
                        (--cloud runs it on your Aictors cloud service, --url on another address)
  mcp                   Serve the local browser and run tools over stdio (your agent starts this)
  view [dir]            Open the read-only viewer over a project's .aictors/ folder
  doctor                Check Node, Chrome, the viewer port and how local runs are billed

Studio runs use your own Anthropic API key or OpenAI-compatible endpoint, never a Claude plan.`;

const NO_CONNECTION =
  'No model connection: set ANTHROPIC_API_KEY, or set one up in `aictors studio` (Settings).';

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
    throw new Error(NO_CONNECTION);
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

async function runCloud(
  checklist: string | undefined,
  flags: { resume: boolean; 'max-steps'?: string; url?: string }
): Promise<void> {
  if (!checklist) throw new Error('Name a checklist: aictors run <checklist> --cloud.');
  if (flags.resume) throw new Error('A cloud run cannot be resumed: start it again.');
  const project = resolve(projectDir());
  const { buildRequest, CloudClient, cloudService, saveCloudRun } = await import('./cloud.ts');
  const { resolveConnection } = await import('./credentials.ts');
  const client = new CloudClient(cloudService());
  const connection = await resolveConnection();
  if (!connection || (!connection.apiKey && connection.provider === 'anthropic')) {
    throw new Error(NO_CONNECTION);
  }
  const request = await buildRequest({
    project,
    checklist,
    connection,
    url: flags.url,
    maxSteps: flags['max-steps'] ? Number(flags['max-steps']) : undefined,
  });
  console.error('Starting a browser in the cloud...');
  const started = await client.start(request);
  console.error(`Cloud run ${started.id} started on ${started.model}, at ${started.url}`);
  let stopping = false;
  process.on('SIGINT', () => {
    if (stopping) process.exit(130);
    stopping = true;
    console.error('Stopping the run. Ctrl+C again to leave it.');
    client.stop(started.id).catch((err: Error) => console.error(err.message));
  });
  let last: string | null = null;
  const done = await client.follow(started.id, (r) => {
    if (r.last && r.last !== last) console.error(`  ${r.last.slice(0, 120)}`);
    last = r.last;
  });
  const saved = await saveCloudRun(client, project, done);
  console.log(
    [
      `Run ${done.status}${done.outcome ? `: ${done.outcome}` : ''}.`,
      done.error,
      saved && `Report: .aictors/runs/${saved}/ (open it with \`npx aictors studio\`)`,
    ]
      .filter(Boolean)
      .join('\n')
  );
  process.exitCode = done.status === 'completed' && done.outcome === 'passed' ? 0 : 1;
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  strict: false,
  options: {
    resume: { type: 'boolean', default: false },
    'max-steps': { type: 'string' },
    cloud: { type: 'boolean', default: false },
    url: { type: 'string' },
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
    const flags = values as { resume: boolean; 'max-steps'?: string; url?: string };
    if (flags.url && !values.cloud) {
      throw new Error('--url is for --cloud. Here, set local_base_url in .aictors/aictors.json.');
    }
    await (values.cloud ? runCloud(arg, flags) : run(arg, flags));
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

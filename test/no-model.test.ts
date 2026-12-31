/**
 * The policy line, enforced.
 *
 * Inside Claude Code (`aictors mcp`) this package is a tool provider and
 * nothing more: the person's own session does every bit of reasoning, so the
 * MCP server and everything it imports make no model calls, never read a
 * model key and never start a process. Nor do they reach the person's Backsaw
 * sign-in (account.ts), which is the Studio's and the command line's, or start a
 * cloud run: `aictors run --cloud` (cloud.ts, backsaw.ts) is the command line's
 * alone, and never calls a model or reads its key. The standalone Studio may
 * call a model, but only on a connection the person configures (their own
 * Anthropic API key or an OpenAI-compatible endpoint), through one module,
 * model.ts, which only the standalone runner imports. Nothing anywhere uses a
 * Claude subscription: no model SDK, no
 * claude.ai login, no `claude` process, no reading `~/.claude` or Claude
 * Code's credentials. These scans fail the build if any of that changes.
 */

import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { test } from 'node:test';

const SRC = new URL('../src/', import.meta.url);

/** The code without its comments: the policy comments name what they forbid. */
function code(text: string): string {
  return text
    .split('\n')
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .join('\n');
}

async function sources(): Promise<Array<{ file: string; text: string }>> {
  const files = await readdir(SRC, { recursive: true });
  return Promise.all(
    files
      .filter((f) => f.endsWith('.ts') || f.endsWith('.html') || f.endsWith('.js'))
      .map(async (file) => ({ file, text: code(await readFile(new URL(file, SRC), 'utf8')) }))
  );
}

/** Every module specifier a file imports or requires. */
function specifiers(text: string): string[] {
  return [...text.matchAll(/(?:\bfrom|\bimport\(|\brequire\()\s*['"]([^'"]+)['"]/g)].map(
    (m) => m[1]!
  );
}

/** The package's own modules a file imports, statically or dynamically, type imports included. */
function localImports(text: string, from: string): string[] {
  return specifiers(text)
    .filter((s) => s.startsWith('./') || s.startsWith('../'))
    .map((s) => posix.join(posix.dirname(from), s));
}

async function graphOf(entry: string): Promise<Map<string, string>> {
  const all = new Map((await sources()).map((s) => [s.file, s.text]));
  const seen = new Map<string, string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    const text = all.get(file);
    if (text === undefined) return; // package.json and the like
    seen.set(file, text);
    for (const next of localImports(text, file)) visit(next);
  };
  visit(entry);
  return seen;
}

/** The standalone modules: a model call, a key or a process is possible here, and only here. */
const STANDALONE = [
  'model.ts',
  'runner.ts',
  'credentials.ts',
  'account.ts',
  'studio.ts',
  'setup-draft.ts',
  'setup-routes.ts',
  'setup.ts',
  'open-browser.ts',
  'credentials-file.ts',
  'backsaw.ts',
  'cloud.ts',
];

test('the MCP server never reaches the model client, the keys, the Studio or a process', async () => {
  const graph = await graphOf('mcp.ts');
  assert.ok(graph.has('run.ts') && graph.has('ui-server.ts'), 'the graph is followed');
  assert.ok(graph.has('vendor/scoring/scoring.ts'), 'into folders too');
  for (const file of STANDALONE) assert.ok(!graph.has(file), `mcp.ts reaches ${file}`);
  for (const [file, text] of graph) {
    assert.doesNotMatch(text, /\bfetch\(/, `${file} calls fetch`);
    assert.doesNotMatch(
      text,
      /api\.anthropic\.com|chat\/completions|\/v1\/messages/,
      `${file} names a model API`
    );
    assert.doesNotMatch(text, /child_process/, `${file} uses child_process`);
  }
});

test("cloud runs are the command line's alone, and never reach a model or its key", async () => {
  for (const { file, text } of await sources()) {
    const imports = localImports(text, file);
    if (imports.includes('cloud.ts')) assert.equal(file, 'cli.ts', file);
    if (imports.includes('backsaw.ts')) {
      assert.ok(['cli.ts', 'cloud.ts', 'account.ts'].includes(file), file);
    }
    // The sign-in has one reader.
    if (file !== 'account.ts') assert.doesNotMatch(text, /access_token|refresh_token/, file);
  }
  // The sign-in is handed to cloud.ts, which cannot reach the file it is kept in.
  const cloud = await graphOf('cloud.ts');
  assert.ok(cloud.has('backsaw.ts') && cloud.has('files.ts'), 'the graph is followed');
  assert.ok(!cloud.has('credentials-file.ts') && !cloud.has('account.ts'));
  const graph = new Map([...cloud, ...(await graphOf('account.ts'))]);
  assert.ok(graph.has('credentials-file.ts'), 'the graph is followed');
  for (const file of ['model.ts', 'runner.ts', 'credentials.ts', 'setup-draft.ts', 'studio.ts']) {
    assert.ok(!graph.has(file), `cloud.ts reaches ${file}`);
  }
  for (const file of ['cloud.ts', 'backsaw.ts', 'account.ts']) {
    assert.doesNotMatch(
      graph.get(file)!,
      /api_key|API_KEY|\.connection\b|chat\/completions|\/v1\/messages/,
      `${file} touches a model connection`
    );
  }
});

test('only the standalone runner and the setup drafter import the model client', async () => {
  for (const { file, text } of await sources()) {
    const imports = localImports(text, file);
    if (imports.includes('model.ts')) {
      assert.ok(['runner.ts', 'setup-draft.ts'].includes(file), `${file} imports model.ts`);
    }
    // The drafter is reached only from the Studio's setup routes.
    if (imports.includes('setup-draft.ts')) assert.equal(file, 'setup-routes.ts', file);
    if (imports.includes('setup-routes.ts')) assert.equal(file, 'studio.ts', file);
    // And the runner is reached only from the Studio and the CLI's `run`.
    if (imports.includes('runner.ts')) assert.ok(['studio.ts', 'cli.ts'].includes(file), file);
  }
});

test('only the Studio and the CLI import the account, and only it names Backsaw', async () => {
  const importers = (await sources())
    .filter(({ file, text }) => localImports(text, file).includes('account.ts'))
    .map(({ file }) => file);
  assert.deepEqual(importers.sort(), ['cli.ts', 'studio.ts']);
  for (const { file, text } of await sources()) {
    if (file !== 'account.ts') assert.doesNotMatch(text, /backsaw\.app|AICTORS_BACKSAW/, file);
  }
});

const MODEL_SDKS = [
  /^@anthropic-ai\//,
  /^@ai-sdk\//,
  /^ai$/,
  /^openai$/,
  /^@google\/genai$/,
  /^@google-cloud\/vertexai$/,
  /^@mistralai\//,
  /^ollama$/,
  /claude-agent-sdk|claude-code/,
];

test('no source file imports a model SDK, the Agent SDK included', async () => {
  for (const { file, text } of await sources()) {
    for (const spec of specifiers(text)) {
      for (const pattern of MODEL_SDKS) assert.doesNotMatch(spec, pattern, `${file}: ${spec}`);
    }
  }
});

test('nothing starts claude, and the one process started is the browser opener', async () => {
  for (const { file, text } of await sources()) {
    // Agents connect to us; the Studio never starts one. The setup commands the
    // Settings page shows to copy are text, so what is forbidden is a spawn:
    // a process call naming the binary, or the binary as a command array.
    for (const bin of ['claude', 'codex']) {
      assert.doesNotMatch(
        text,
        new RegExp(`(?:spawn|exec|execFile|fork)\\w*\\(\\s*['"\`]${bin}['"\`]`),
        `${file} starts ${bin}`
      );
      assert.doesNotMatch(
        text,
        new RegExp(`\\[\\s*['"\`]${bin}['"\`]\\s*,\\s*\\[`),
        `${file} lists ${bin} as a command`
      );
    }
    if (/child_process/.test(text))
      assert.equal(file, 'open-browser.ts', `${file} starts a process`);
  }
  const opener = (await sources()).find((s) => s.file === 'open-browser.ts')!.text;
  const spawned = [...opener.matchAll(/\['([\w.-]+)',\s*\[/g)].map((m) => m[1]);
  assert.deepEqual(spawned.sort(), ['open', 'rundll32', 'xdg-open']);
  assert.doesNotMatch(opener, /\bexec\(|execSync|execFile|shell:\s*true/);
});

test('no Claude credentials, config or login are read, and keys come from one module', async () => {
  for (const { file, text } of await sources()) {
    assert.doesNotMatch(text, /CLAUDE_CODE_OAUTH_TOKEN|ANTHROPIC_AUTH_TOKEN/, file);
    // studio-setup.js runs in the browser and cannot read a file: it only names the two
    // project files it tells the person to edit themselves, so those names are let through.
    const shown =
      file === 'studio-setup.js'
        ? text.replaceAll('.claude/settings.local.json', '').replaceAll('.claude/settings.json', '')
        : text;
    assert.doesNotMatch(shown, /['"`/\\]\.claude\b/, `${file} touches ~/.claude`);
    // Nor Codex's: its config and sign-in (auth.json) are the person's own.
    assert.doesNotMatch(text, /['"`]\.codex['"`]|auth\.json|CODEX_HOME|\/\.codex\/auth/, file);
    assert.doesNotMatch(text, /keychain|find-generic-password/i, file);
    assert.doesNotMatch(text, /claude\.ai/, `${file} names claude.ai`);
    // doctor may say whether ANTHROPIC_API_KEY is set; only credentials.ts reads it.
    if (file !== 'credentials.ts') {
      assert.doesNotMatch(
        text,
        /process\.env\.ANTHROPIC_API_KEY|process\.env\[['"]ANTHROPIC_API_KEY/,
        file
      );
    }
  }
});

test('one module reads the remote browser address and token', async () => {
  for (const { file, text } of await sources()) {
    if (file === 'remote-browser.ts') continue;
    assert.doesNotMatch(text, /AICTORS_BROWSER_(URL|TOKEN)|process\.env\[BROWSER_URL_ENV/, file);
    // Only the driver, which connects to it, sees them.
    if (file !== 'driver.ts') assert.doesNotMatch(text, /\bremote\.(url|token)\b/, file);
  }
});

test('the published dependencies carry no model SDK either', async () => {
  const pkg = JSON.parse(await readFile(join(SRC.pathname, '..', 'package.json'), 'utf8'));
  for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
    for (const pattern of MODEL_SDKS) assert.doesNotMatch(name, pattern, name);
  }
});

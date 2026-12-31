import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { DIRECT_TOOL_SPECS } from '@stuntkit/browser-toolset/direct-tools';

const root = join(import.meta.dirname, '..');
const plugin = join(root, 'plugin');
const read = (...path: string[]) => readFileSync(join(...path), 'utf8');
const pkg = JSON.parse(read(root, 'package.json')) as { version: string };

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

test('plugin: manifest version matches the package', () => {
  const manifest = JSON.parse(read(plugin, '.claude-plugin', 'plugin.json'));
  assert.equal(manifest.name, 'aictors');
  assert.equal(manifest.version, pkg.version);
});

test('plugin: every aictors pin is the exact package version', () => {
  const pins = files(plugin).flatMap((file) => [
    ...readFileSync(file, 'utf8').matchAll(/aictors@(\d[^\s"'`)]*)/g),
  ]);
  assert.ok(pins.length > 0);
  for (const [, version] of pins) assert.equal(version, pkg.version);
});

test('plugin: .mcp.json starts the pinned package as the local server', () => {
  const { mcpServers } = JSON.parse(read(plugin, '.mcp.json'));
  assert.deepEqual(Object.keys(mcpServers), ['local']);
  assert.deepEqual(mcpServers.local.args, ['-y', `aictors@${pkg.version}`, 'mcp']);
});

test('plugin: the actor agent names only tools the MCP server registers', () => {
  const registered = new Set([
    ...DIRECT_TOOL_SPECS.map((spec) => spec.name),
    ...[...read(root, 'src', 'mcp.ts').matchAll(/registerTool\(\s*'([a-z_]+)'/g)].map((m) => m[1]),
  ]);
  const agent = read(plugin, 'agents', 'aictors-actor.md');
  const tools = [...agent.matchAll(/mcp__plugin_aictors_local__([a-z_]+)/g)].map((m) => m[1]);
  assert.ok(tools.length > 0);
  for (const tool of tools) assert.ok(registered.has(tool), `${tool} is not registered`);
});

test('plugin: no file the directory would hold or refuse', () => {
  for (const file of files(plugin)) {
    assert.ok(!/(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|\.npmrc)$/.test(file), file);
    assert.ok(statSync(file).size < 256 * 1024, `${file} is over 256 KiB`);
  }
});

const chatgpt = join(root, 'plugin-chatgpt');

test('chatgpt plugin: the marketplace lists it, and every file its manifest names exists', () => {
  const market = JSON.parse(read(root, '.agents', 'plugins', 'marketplace.json'));
  assert.equal(join(root, market.plugins[0].source.path), chatgpt);
  const manifest = JSON.parse(read(chatgpt, '.codex-plugin', 'plugin.json'));
  assert.equal(manifest.name, market.plugins[0].name);
  assert.equal(manifest.version, pkg.version);
  const { composerIcon, logo } = manifest.interface;
  for (const path of [manifest.skills, manifest.mcpServers, composerIcon, logo]) {
    assert.ok(statSync(join(chatgpt, path)), path);
  }
});

test('chatgpt plugin: its server and every pin are the exact package version', () => {
  const { mcpServers } = JSON.parse(read(chatgpt, '.mcp.json'));
  assert.deepEqual(mcpServers.aictors.args, ['-y', `aictors@${pkg.version}`, 'mcp']);
  // The portable layout, or a cwd, would start the server away from the project.
  assert.equal(mcpServers.aictors.cwd, undefined);
  assert.ok(!readdirSync(chatgpt).some((f) => f === 'plugin.json' || f === 'mcp.json'));
  for (const file of files(chatgpt)) {
    for (const [, version] of readFileSync(file, 'utf8').matchAll(/aictors@(\d[^\s"'`)]*)/g)) {
      assert.equal(version, pkg.version, file);
    }
  }
});

test('chatgpt plugin: the skills share the file format and name no Claude Code command', () => {
  const format = (dir: string) =>
    read(dir, 'skills', 'setup', 'files.md').match(/```jsonc[\s\S]*?```/)![0];
  assert.equal(format(chatgpt), format(plugin));
  for (const file of files(join(chatgpt, 'skills'))) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /\/aictors:|CLAUDE\.md|mcp__plugin_/, file);
  }
});

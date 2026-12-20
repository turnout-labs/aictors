// Makes the npm package a Claude Code plugin too, for the marketplace at
// https://aictors.app/marketplace.json, whose `npm` source installs the
// package's root. It writes `.claude-plugin/plugin.json` (gitignored) from
// `plugin/`, pointing at the files there, and `prepack` runs it.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (...path) => JSON.parse(readFileSync(join(root, 'plugin', ...path), 'utf8'));

const hooks = JSON.stringify(read('hooks', 'hooks.json').hooks).replaceAll(
  '${CLAUDE_PLUGIN_ROOT}/',
  '${CLAUDE_PLUGIN_ROOT}/plugin/'
);

const manifest = {
  ...read('.claude-plugin', 'plugin.json'),
  skills: './plugin/skills/',
  agents: ['./plugin/agents/aictors-actor.md'],
  hooks: JSON.parse(hooks),
  icon: './plugin/.claude-plugin/icon.png',
  mcpServers: read('.mcp.json').mcpServers,
};
writeFileSync(
  join(root, '.claude-plugin', 'plugin.json'),
  `${JSON.stringify(manifest, null, 2)}\n`
);
console.log('npm plugin: .claude-plugin/plugin.json');

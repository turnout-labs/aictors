// Keeps the Claude Code plugin in `plugin/` and the ChatGPT plugin in
// `plugin-chatgpt/` on the package's version: each `plugin.json` version and
// every `aictors@x.y.z` pin.
// `pnpm version-packages` runs it after `changeset version`, so the
// "Version packages" pull request moves the plugins with the package.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const pin = /aictors@\d+\.\d+\.\d+(?:-[\w.]+)?/g;

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const plugins = ['plugin', 'plugin-chatgpt'].map((dir) => join(root, dir));
const manifests = [
  join(root, 'plugin', '.claude-plugin', 'plugin.json'),
  join(root, 'plugin-chatgpt', '.codex-plugin', 'plugin.json'),
];
for (const file of plugins.flatMap(files)) {
  if (!/\.(json|md|mjs)$/.test(file)) continue;
  const before = readFileSync(file, 'utf8');
  let after = before.replace(pin, `aictors@${version}`);
  if (manifests.includes(file))
    after = after.replace(/"version": "[^"]+"/, `"version": "${version}"`);
  if (after !== before) writeFileSync(file, after);
}
console.log(`plugins: aictors@${version}`);

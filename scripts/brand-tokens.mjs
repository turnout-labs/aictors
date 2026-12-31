// Copies the token block of docs/brand/tokens.css into every surface that
// carries one. `node scripts/brand-tokens.mjs` writes; test/brand-tokens.test.mjs
// fails while a copy differs.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const START = '/* brand-tokens:start */';
const END = '/* brand-tokens:end */';
const root = new URL('..', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');

export const SOURCE = 'docs/brand/tokens.css';
export const TARGETS = [
  'site/index.html',
  'site/404.html',
  'src/ui.html',
  'src/report.ts',
  'docs/brand/kit.html',
];

function block(text, file) {
  const a = text.indexOf(START);
  const b = text.indexOf(END);
  if (a < 0 || b < a) throw new Error(`${file}: no ${START} ... ${END} markers`);
  return { from: a + START.length, to: b, css: text.slice(a + START.length, b) };
}

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
// Whitespace never matters to the comparison, so prettier may reflow a copy.
const normalise = (css) => stripComments(css).replace(/\s+/g, '');
const minify = (css) =>
  stripComments(css)
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,])\s*/g, '$1')
    .trim();

/** The targets whose copy differs from the source. */
export function stale() {
  const want = normalise(block(read(SOURCE), SOURCE).css);
  return TARGETS.filter((file) => normalise(block(read(file), file).css) !== want);
}

function sync() {
  const css = block(read(SOURCE), SOURCE).css.trim();
  for (const file of TARGETS) {
    const text = read(file);
    const { from, to } = block(text, file);
    const indent = text.slice(text.lastIndexOf('\n', from) + 1).match(/^\s*/)[0];
    const body = file.endsWith('.ts')
      ? minify(css)
      : `\n${css
          .split('\n')
          .map((l) => (l ? indent + l : l))
          .join('\n')}\n${indent}`;
    writeFileSync(new URL(file, root), text.slice(0, from) + body + text.slice(to));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  sync();
  console.log(`Synced ${SOURCE} into ${TARGETS.join(', ')}`);
}

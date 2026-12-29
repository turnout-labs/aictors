import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { iconSvg, lockupSvg } from '../src/brand.ts';

test('the site and plugin ship the same marks as Studio and the kit', () => {
  for (const path of ['docs/brand/aictors-icon.svg', 'site/favicon.svg']) {
    assert.equal(readFileSync(path, 'utf8').trim(), iconSvg());
  }
  assert.deepEqual(
    readFileSync('plugin/.claude-plugin/icon.png'),
    readFileSync('docs/brand/aictors-icon-512.png')
  );
});

test('the site and kit draw the same lockup as Studio', () => {
  const paths = [...lockupSvg().matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(paths.length, 2);
  for (const path of [
    'docs/brand/aictors-lockup-ink.svg',
    'docs/brand/aictors-lockup-paper.svg',
    'docs/brand/kit.html',
    'site/index.html',
  ]) {
    const text = readFileSync(path, 'utf8');
    for (const d of paths) assert.ok(text.includes(`d="${d}"`), path);
  }
});

test('script evidence and verdict text have at least 4.5:1 contrast', () => {
  const css = readFileSync('docs/brand/tokens.css', 'utf8');
  function luminance(token: string) {
    const hex = css.match(new RegExp('--' + token + ': #([a-f0-9]{6});'))?.[1];
    assert.ok(hex, token);
    const [r, g, b] = [0, 2, 4].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  for (const [text, ground] of [
    ['ink', 'rev-blue'],
    ['pass', 'paper'],
    ['fail', 'paper'],
    ['unsure', 'paper'],
  ]) {
    assert.ok((luminance(ground) + 0.05) / (luminance(text) + 0.05) >= 4.5, text + ' on ' + ground);
  }
});

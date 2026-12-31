import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { iconSvg, lockupSvg, steelSvg, studioNameSvg } from '../src/brand.ts';

test('the site and plugin ship the same marks as Studio and the kit', () => {
  for (const path of ['docs/brand/aictors-icon.svg', 'site/favicon.svg']) {
    assert.equal(readFileSync(path, 'utf8').trim(), iconSvg());
  }
  for (const path of ['docs/brand/aictors-steel.svg', 'site/steel.svg']) {
    assert.equal(readFileSync(path, 'utf8').trim(), steelSvg());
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
    'docs/brand/aictors-lockup-graphite.svg',
    'docs/brand/aictors-lockup-white.svg',
    'docs/brand/kit.html',
  ]) {
    const text = readFileSync(path, 'utf8');
    for (const d of paths) assert.ok(text.includes(`d="${d}"`), path);
  }
});

test('the site sets the name alone, drawn as in the lockup', () => {
  const [mark, name] = [...lockupSvg().matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
  const site = readFileSync('site/index.html', 'utf8');
  assert.ok(site.includes(`d="${name}"`), 'the name');
  assert.ok(!site.includes(`d="${mark}"`), 'no mark beside the name');
});

test('Studio sets the name alone in its bar, as the site does', () => {
  const [mark, name] = [...lockupSvg().matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(studioNameSvg().includes(`d="${name}"`), 'the name');
  assert.ok(!studioNameSvg().includes(`d="${mark}"`), 'no mark beside the name');
});

test('text and verdicts have at least 4.5:1 contrast', () => {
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
  function contrast(a: string, b: string) {
    const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (light + 0.05) / (dark + 0.05);
  }
  for (const [text, ground] of [
    ['graphite', 'white'],
    ['graphite', 'aluminium'],
    ['steel', 'white'],
    ['steel', 'aluminium'],
    ['mist', 'graphite'],
    ['fail', 'white'],
    ['white', 'fail'],
  ]) {
    assert.ok(contrast(text, ground) >= 4.5, text + ' on ' + ground);
  }
});

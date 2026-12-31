import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('the site lists every persona Studio offers', () => {
  const studio = readFileSync('src/studio.js', 'utf8');
  const from = studio.indexOf('const PERSONAS = [');
  const block = studio.slice(from, studio.indexOf('\n  ];', from));
  const names = [...block.matchAll(/^ {6}name: '([^']+)'/gm)].map((m) => m[1]);
  assert.ok(names.length >= 6, 'found the personas in src/studio.js');
  const site = readFileSync('site/index.html', 'utf8');
  const llms = readFileSync('site/llms.txt', 'utf8');
  for (const name of names) {
    assert.ok(site.includes(`<h3>${name}</h3>`), `site/index.html shows ${name}`);
    assert.ok(llms.includes(`- ${name}:`), `site/llms.txt lists ${name}`);
  }
});

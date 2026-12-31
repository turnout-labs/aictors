import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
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

test('the site runs its own script, Cloudflare Web Analytics and nothing inline', () => {
  const site = readFileSync('site/index.html', 'utf8');
  const scripts = [...site.matchAll(/<script\b([^>]*)>/gi)].map((m) => m[1].trim());
  assert.deepEqual(scripts.sort(), ['src="/site.js" defer', 'type="application/ld+json"']);
  assert.doesNotMatch(site, /\son[a-z]+="/, 'no inline event handlers');
  // Cloudflare adds its analytics script as it serves the page.
  const headers = readFileSync('site/_headers', 'utf8');
  assert.match(headers, /; script-src 'self' https:\/\/static\.cloudflareinsights\.com;/);
  assert.match(headers, /; connect-src 'self';/);
});

test('every tab on the site names a panel that exists', () => {
  const site = readFileSync('site/index.html', 'utf8');
  const controls = [...site.matchAll(/aria-controls="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(controls.length > 10);
  for (const id of controls) assert.ok(site.includes(`id="${id}"`), `a panel with id ${id}`);
});

test('the film has a file and a still for each scheme, and may play', () => {
  const site = readFileSync('site/index.html', 'utf8');
  for (const scheme of ['light', 'dark']) {
    for (const file of [`studio-${scheme}.mp4`, `studio-${scheme}.webp`]) {
      assert.ok(site.includes(`"/${file}"`), `site/index.html uses ${file}`);
      assert.ok(statSync(`site/${file}`).size < 2_000_000, `${file} is under 2 MB`);
    }
  }
  assert.match(readFileSync('site/_headers', 'utf8'), /; media-src 'self';/);
});

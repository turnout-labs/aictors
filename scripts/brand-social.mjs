// Saves the social cards in docs/brand/social.html, each to the file it names.
// `pnpm brand:social`, with Google Chrome installed.

import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = new URL('..', import.meta.url);
const executablePath = process.env.CHROME_PATH;
const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
await page.goto(new URL('docs/brand/social.html', root).href);
await page.evaluate('document.fonts.ready.then(() => true)');
for (const card of await page.locator('.card').all()) {
  const file = await card.getAttribute('data-file');
  const path = fileURLToPath(new URL(file, root));
  mkdirSync(dirname(path), { recursive: true });
  await card.screenshot({ path });
  console.log(file);
}
await browser.close();

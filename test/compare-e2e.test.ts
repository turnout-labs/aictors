/**
 * The Compare and Measured tabs in headless Chrome, over run folders written
 * here and the server started from source. Requests are held or failed in the
 * browser where a test needs a slow or broken answer. Skipped, saying so, on a
 * machine with no Chrome. Set AICTORS_COMPARE_SHOTS to a folder to keep pictures.
 */

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { type Browser, type BrowserContextOptions, chromium, type Page } from 'playwright-core';

import { runningMarker } from '../src/files.ts';
import { startUi, type UiServer } from '../src/ui-server.ts';

const SHOTS = process.env.AICTORS_COMPARE_SHOTS;
const HOSTILE = '<img src=x onerror="window.pwned=1"><b>Delivery</b> cost is shown';

/** A path with nowhere to wrap. */
const LONG = 'confirm_your_delivery_address_and_payment_details_before_ordering';

let browser: Browser | null = null;
let dir: string;
let ui: UiServer;

type Verdict = 'passed' | 'failed' | 'error';
const CHECKS = [
  { key: 'search', description: 'The home page has a search box' },
  { key: 'pay', description: 'A guest can pay without an account' },
  { key: 'delivery', description: HOSTILE },
  { key: 'basket', description: 'The basket keeps its items' },
];

/** A run folder: `lcp` in ms and the rules the checkout breaks set what is measured. */
async function writeRun(
  id: string,
  day: number,
  verdicts: Verdict[],
  over: {
    lcp?: number;
    rules?: string[];
    measured?: boolean;
    run?: Record<string, unknown>;
  } = {}
): Promise<void> {
  const folder = join(dir, 'runs', id);
  await mkdir(folder, { recursive: true });
  const at = (s: number) => `2026-12-${String(day).padStart(2, '0')}T10:00:${s}Z`;
  const home = { url: 'http://localhost:3000/', title: 'Home' };
  const checkout = { url: 'http://localhost:3000/checkout/' + LONG, title: 'Checkout' };
  const lines =
    over.measured === false
      ? [{ at: at(10), tool: 'start_run', text: 'Started' }]
      : [
          { at: at(10), tool: 'start_run', text: 'Started', page: home },
          { at: at(12), tool: 'click', text: 'Clicked Checkout', page: checkout, ms: 40 },
          {
            at: at(15),
            tool: 'type',
            text: 'Typed a name',
            page: checkout,
            waits: [{ ms: over.lcp ?? 1200 }],
          },
        ];
  await writeFile(
    join(folder, 'activity.jsonl'),
    lines.map((line) => JSON.stringify(line) + '\n').join('')
  );
  if (over.measured !== false) {
    const load = { ttfb_ms: 120, lcp_ms: over.lcp ?? 1200, cls: 0.02 };
    await writeFile(
      join(folder, 'audits.json'),
      JSON.stringify({
        format: 'aictors.audits/1',
        pages: [
          { url: home.url, at: at(11), load, fields: { total: 1, required: 0 }, issues: [] },
          {
            url: checkout.url,
            at: at(13),
            load: null,
            fields: { total: 6, required: 4 },
            issues: (over.rules ?? ['label']).map((rule) => ({
              rule,
              impact: rule === 'label' ? 'critical' : 'serious',
              help: rule === 'label' ? 'Form fields must have labels' : `<i>${rule}</i> is broken`,
              count: 2,
            })),
          },
        ],
      })
    );
  }
  await writeFile(
    join(folder, 'run.json'),
    JSON.stringify({
      format: 'aictors.run/1',
      id,
      runner: { kind: 'local', judged: false, client: { name: 'claude-code', version: '2' } },
      status: 'completed',
      url: home.url,
      started_at: at(10),
      finished_at: at(50),
      checklist: 'shop',
      actor: 'shopper',
      checklist_snapshot: { name: 'Shop', instructions: 'Buy a mug.', checks: CHECKS },
      results: CHECKS.map((c, i) => ({
        check: c.key,
        status: verdicts[i],
        evidence: `What the actor saw for ${c.key}.`,
      })),
      score: {
        score: null,
        outcome: verdicts.every((v) => v === 'passed') ? 'passed' : 'failed',
      },
      summary: 'Reached the payment step.',
      cloud: null,
      ...over.run,
    })
  );
}

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'aictors-compare-'));
  // Six alike, the fewest that judge a number: five set the usual range beside the one compared with.
  for (const [i, lcp] of [1100, 1300, 1200, 1250, 1150, 1200, 4200].entries()) {
    await writeRun(`steady-${i + 1}`, 10 + i, ['passed', 'passed', 'passed', 'passed'], {
      lcp,
      run: { checklist: 'steady' },
    });
  }
  await writeRun('shop-1', 1, ['passed', 'passed', 'failed', 'passed'], { lcp: 1100 });
  await writeRun('shop-2', 2, ['passed', 'passed', 'failed', 'passed'], { lcp: 1300 });
  await writeRun('shop-3', 3, ['passed', 'passed', 'failed', 'passed'], { lcp: 1200 });
  await writeRun('shop-4', 4, ['passed', 'failed', 'passed', 'passed'], {
    lcp: 4200,
    rules: ['color-contrast'],
  });
  await writeRun('shop-5', 5, ['passed', 'failed', 'passed', 'passed'], {
    run: { actor: HOSTILE, checklist: 'other' },
  });
  await writeRun('old-1', 6, ['passed', 'passed', 'passed', 'passed'], {
    measured: false,
    run: { checklist: 'old', actor: HOSTILE },
  });
  await writeRun('old-2', 7, ['passed', 'passed', 'passed', 'passed'], {
    measured: false,
    run: { checklist: 'old' },
  });
  // A check that broke with a fix, one that stays failed, and a fix left on a pass.
  await writeRun('mend-1', 20, ['passed', 'passed', 'failed', 'passed'], {
    run: { checklist: 'mend' },
  });
  await writeRun('mend-2', 21, ['passed', 'failed', 'failed', 'passed'], {
    run: {
      checklist: 'mend',
      results: [
        { check: 'search', status: 'passed', evidence: 'A search box.', fix: 'Never shown.' },
        { check: 'pay', status: 'failed', evidence: 'Pay asks for an account.', fix: HOSTILE },
        { check: 'delivery', status: 'failed', evidence: 'No delivery cost.' },
        { check: 'basket', status: 'passed', evidence: 'Two mugs.' },
      ],
    },
  });
  // A fix beside an observation: what was only noted gets its own heading.
  await writeRun('noted-1', 22, ['failed', 'passed', 'passed', 'passed'], {
    run: {
      checklist: 'noted',
      results: [
        { check: 'search', status: 'failed', evidence: 'No search box.', fix: 'Add a search box.' },
        { check: 'pay', status: 'informational', evidence: 'The shop sounds friendly.' },
        { check: 'delivery', status: 'passed', evidence: 'Shown in the basket.' },
        { check: 'basket', status: 'passed', evidence: 'Two mugs.' },
      ],
    },
  });
  ui = await startUi({ root: dir, port: 4900 });
  browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => null);
});

after(async () => {
  await browser?.close();
  await ui?.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

/** A page signed in and open at a run. It fails the test on any console error it did not expect. */
async function open(
  run: string,
  options: BrowserContextOptions = {},
  setUp?: (page: Page) => Promise<unknown>
) {
  const context = await browser!.newContext({
    locale: 'en-GB',
    timezoneId: 'Europe/London',
    ...options,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (err) => errors.push(err.message));
  await setUp?.(page);
  await page.goto(ui.link(`/runs/${run}`));
  await page.getByRole('heading', { name: 'Shop' }).waitFor();
  return { page, errors, close: () => context.close() };
}

const tab = (page: Page, name: string) => page.getByRole('tab', { name });
const headline = (page: Page) => page.locator('.compare-headline');
const base = (page: Page) => page.getByLabel('Compare with');

test('a finished run shows what changed since the run before', async (t) => {
  if (!browser) return t.skip('No Chrome on this machine');
  const { page, errors, close } = await open('shop-4');
  // The summary says it in one line, which opens the tab.
  const line = page.locator('.summary-compare');
  assert.match(await line.innerText(), /Compared with 3 Dec 2026.*1 broke \(pay\)/s);
  await line.getByRole('button').click();
  await headline(page).waitFor();
  assert.equal(await tab(page, 'Compare').getAttribute('aria-selected'), 'true');
  await page.waitForFunction(() => document.activeElement?.id === 'tab-compare');

  const panel = page.getByRole('tabpanel');
  const rows = await panel.locator('.section').first().locator('.change').allInnerTexts();
  assert.equal(rows.filter((r) => /Broke|Fixed/.test(r)).length, 2);
  assert.match(rows[0]!, /A guest can pay.*Passed before, failed now\. Passed in 3 of 3.*Broke/s);
  assert.match(rows[1]!, /Fixed/);
  assert.equal(await panel.locator('details.unchanged').getAttribute('open'), null);
  assert.match(
    await panel.locator('details.unchanged summary').innerText(),
    /2 checks did not change: 2 passed/
  );

  // Its results are not those of the runs before, so its numbers are not judged by them.
  const cells = async (p: Page) =>
    (
      await p
        .getByRole('tabpanel')
        .getByRole('row', { name: /Slowest main content/ })
        .getByRole('cell')
        .allInnerTexts()
    ).map((c) => c.replace(/\s+/g, ' '));
  assert.deepEqual(await cells(page), ['1.2 s', '4.2 s', 'Not known yet', 'Too early to say']);
  assert.ok(await panel.getByRole('row', { name: /Browser steps|Steps/ }).isVisible());
  assert.ok(await panel.getByText('Form fields must have labels').isVisible());
  assert.ok(await panel.getByText('Resolved', { exact: true }).first().isVisible());

  // A changed check goes to its evidence.
  await panel.getByRole('button', { name: 'A guest can pay without an account' }).click();
  await page.locator('#check-pay .check-detail').waitFor();
  // A run.json from before fixes were recorded: the evidence alone, under the new stamp.
  assert.equal(await page.locator('#check-pay .check-detail .fix').count(), 0);
  assert.ok(await page.locator('#check-pay .check-detail .evidence').isVisible());
  assert.equal(await page.locator('#label-pay').innerText(), 'Fix');
  assert.equal(await panel.getByText('Suggested fix').count(), 0);

  // Enough runs with the same results: the number is judged.
  await page.goto(ui.link('/runs/steady-7'));
  await tab(page, 'Compare').click();
  await headline(page).filter({ hasText: 'worse' }).waitFor();
  assert.deepEqual(await cells(page), ['1.2 s', '4.2 s', '0.9 s to 1.6 s over 5 runs', 'Worse']);
  assert.deepEqual(errors, []);
  await close();
});

test('a check that broke shows the fix this run suggests, as text', async (t) => {
  if (!browser) return t.skip('No Chrome on this machine');
  const { page, errors, close } = await open('mend-2');
  // The list to act on: every failed check, with its fix when it has one, then
  // its evidence, labelled, so that evidence is never read as a suggestion.
  const fixes = page.getByRole('region', { name: 'Highlights' }).locator('.fixes');
  assert.equal(await fixes.getByRole('heading', { name: 'What to fix' }).count(), 1);
  const items = fixes.getByRole('listitem');
  const listed = await items.allInnerTexts();
  assert.equal(listed.length, 2);
  assert.ok(listed[0]!.includes('A guest can pay without an account'));
  assert.ok(listed[0]!.indexOf(HOSTILE) > 0);
  assert.ok(listed[0]!.indexOf(HOSTILE) < listed[0]!.indexOf('Evidence: Pay asks for an account.'));
  assert.equal(await items.nth(0).locator('.fix-text').count(), 1);
  // One with no fix, as an older run has: the evidence line alone.
  assert.ok(listed[1]!.includes('Evidence: No delivery cost.'));
  assert.equal(await items.nth(1).locator('.fix-text').count(), 0);
  assert.equal(await items.nth(1).locator('p').count(), 1);
  assert.ok(
    await fixes.getByText('Suggested by the actor from what it saw in this run.').isVisible()
  );
  assert.equal(await page.getByText('Never shown.').count(), 0);
  assert.match(await page.locator('.counts').innerText(), /2\s*To fix/);

  await tab(page, 'Compare').click();
  await headline(page).waitFor();
  const panel = page.getByRole('tabpanel');
  const rows = await panel
    .locator('.section')
    .first()
    .locator('ul.group > .change')
    .allInnerTexts();
  assert.equal(rows.filter((r) => /Broke|Fixed/.test(r)).length, 1);
  assert.match(rows[0]!, /Passed before, failed now\./);
  assert.ok(rows[0]!.includes('Suggested fix: ' + HOSTILE));
  // The fix leads in the page's ink, and the evidence it rests on follows, quieter.
  assert.ok(
    rows[0]!.indexOf('Suggested fix: ') < rows[0]!.indexOf('Evidence: Pay asks for an account.')
  );
  const notes = panel.locator('.section').first().locator('ul.group > .change').first();
  const ink = (selector: string) =>
    notes
      .locator(selector)
      .last()
      .evaluate((el) => getComputedStyle(el).color);
  assert.equal(
    await ink('.change-note.fix-text'),
    await page.evaluate(() => getComputedStyle(document.body).color)
  );
  assert.notEqual(await ink('.change-note.fix-text'), await ink('.change-note:not(.fix-text)'));
  // What stayed the same is counted in the words of the stamps.
  await panel.locator('details.unchanged summary').click();
  assert.match(
    await panel.locator('details.unchanged summary').innerText(),
    /3 checks did not change: 2 passed, 1 to fix/
  );
  const same = await panel.locator('details.unchanged .change').allInnerTexts();
  assert.equal(same.filter((r) => /Fix$/.test(r.trim())).length, 1);
  assert.equal(same.filter((r) => /Suggested fix/.test(r)).length, 0);

  assert.equal(await page.evaluate(() => 'pwned' in window), false);
  assert.equal(await page.locator('#app b, #app img[src="x"]').count(), 0);
  assert.deepEqual(errors, []);
  await close();
});

test('what was only noted sits under its own heading beside a list of fixes', async (t) => {
  if (!browser) return t.skip('No Chrome on this machine');
  const { page, errors, close } = await open('noted-1');
  const highlights = page.getByRole('region', { name: 'Highlights' });
  assert.ok(await highlights.getByRole('heading', { name: 'What to fix' }).isVisible());
  assert.ok(await highlights.getByRole('heading', { name: 'Also noted' }).isVisible());
  // The observation is in the second list, not among the fixes.
  const noted = highlights.getByRole('list', { name: 'Also noted' });
  assert.ok(await noted.getByText('The shop sounds friendly.').isVisible());
  assert.equal(
    await highlights.locator('.fixes').getByText('The shop sounds friendly.').count(),
    0
  );
  assert.equal(await highlights.locator('.fixes').getByRole('listitem').count(), 1);
  assert.deepEqual(errors, []);
  await close();

  // With nothing to fix there is one list, and no heading to set it apart.
  const passed = await open('steady-1');
  const calm = passed.page.getByRole('region', { name: 'Highlights' });
  await calm.getByText('Reached the payment step.').waitFor();
  assert.equal(await calm.getByRole('heading', { name: 'Also noted' }).count(), 0);
  assert.equal(await calm.getByRole('heading', { name: 'What to fix' }).count(), 0);
  assert.deepEqual(passed.errors, []);
  await passed.close();
});

test('text from files is shown as text', async (t) => {
  if (!browser) return t.skip('No Chrome on this machine');
  const { page, errors, close } = await open('shop-4');
  const panel = (id: string) => page.locator(`#panel-${id}`);
  await tab(page, 'Compare').click();
  await panel('compare').getByText(HOSTILE).waitFor();
  await panel('compare').getByText('<i>color-contrast</i> is broken').waitFor();
  await tab(page, 'Measured').click();
  await panel('measured').getByText('<i>color-contrast</i> is broken').waitFor();
  // An actor's name reaches a caveat.
  await page.goto(ui.link('/runs/old-2'));
  await tab(page, 'Compare').click();
  await page.locator('.caveats').getByText(HOSTILE).waitFor();
  assert.equal(await page.evaluate(() => 'pwned' in window), false);
  assert.equal(await page.locator('#app b, #app i, #app img[src="x"]').count(), 0);
  assert.deepEqual(errors, []);
  await close();
});

test('the base can be changed, and a live update keeps it with the tab and focus', async (t) => {
  if (!browser) return t.skip('No Chrome on this machine');
  const { page, errors, close } = await open('shop-4');
  await tab(page, 'Compare').click();
  await base(page).waitFor();
  assert.deepEqual(await base(page).locator('option').allTextContents(), [
    '3 Dec 2026, 10:00, Failed',
    '2 Dec 2026, 10:00, Failed',
    '1 Dec 2026, 10:00, Failed',
  ]);
  assert.equal(await base(page).inputValue(), 'shop-3');
  await base(page).focus();
  await base(page).selectOption('shop-1');
  await page.locator('.summary-compare', { hasText: '1 Dec 2026' }).waitFor();
  assert.match(await page.locator('#status').innerText(), /1 broke/);
  await page.locator('details.unchanged summary').click();
  await base(page).focus();

  // The run before it is judged again on disk: the page follows, and stays where it was.
  await page.evaluate(() => (document.querySelector('.compare-headline')!.id = 'drawn-before'));
  await writeRun('shop-1', 1, ['failed', 'passed', 'failed', 'passed'], { lcp: 1100 });
  await page.locator('.compare-headline:not(#drawn-before)', { hasText: 'search' }).waitFor();
  assert.equal(await base(page).inputValue(), 'shop-1');
  assert.equal(await tab(page, 'Compare').getAttribute('aria-selected'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'compare-base');
  assert.notEqual(await page.locator('details.unchanged').getAttribute('open'), null);

  // The picked run is deleted: back to the run before.
  await rm(join(dir, 'runs', 'shop-1'), { recursive: true });
  await page.locator('.summary-compare', { hasText: '3 Dec 2026' }).waitFor();
  assert.equal(await base(page).inputValue(), 'shop-3');
  // Too few earlier runs for a usual range, and it says so.
  assert.ok(await page.getByText('A usual range needs at least 5 earlier runs').isVisible());
  assert.ok(await page.getByText('Too early to say').first().isVisible());
  await writeRun('shop-1', 1, ['passed', 'passed', 'failed', 'passed'], { lcp: 1100 });
  assert.deepEqual(
    errors.filter((e) => !/404/.test(e)),
    []
  );
  await close();
});

test('with nothing earlier, or nothing recorded, the tabs say what to do', async (t) => {
  if (!browser) return t.skip('No Chrome on this machine');
  const { page, errors, close } = await open('old-1');
  assert.equal(await page.locator('.summary-compare').count(), 0);
  await tab(page, 'Compare').click();
  await page.getByRole('heading', { name: 'Nothing to compare with yet' }).waitFor();
  assert.ok(await page.getByText(/run this checklist again/).isVisible());
  await tab(page, 'Measured').click();
  await page.getByRole('heading', { name: 'Nothing was measured on this run' }).waitFor();
  // A long actor name is cut short in the header rather than widening a phone's page.
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
  await close();
});

test('the Measured tab shows the numbers with their hints, then each page', async (t) => {
  if (!browser) return t.skip('No Chrome on this machine');
  const { page, errors, close } = await open('shop-4');
  await tab(page, 'Measured').click();
  const panel = page.getByRole('tabpanel');
  await panel.getByText(/actor did not judge them.*find only some/).waitFor();
  assert.ok(await panel.getByText('Times the actor typed something').isVisible());
  assert.ok(
    await panel.getByRole('heading', { name: 'http://localhost:3000/checkout/' }).isVisible()
  );
  assert.ok(await panel.getByText('6, 4 required').isVisible());
  assert.ok(await panel.getByText(/without a full page load/).isVisible());
  assert.ok(
    await panel.getByText('The automated check found no accessibility problems.').isVisible()
  );
  assert.ok(await panel.getByText('Serious impact').isVisible());
  assert.deepEqual(errors, []);
  await close();
});

test('a slow or failed answer leaves the run readable, and a late one changes nothing', async (t) => {
  if (!browser) return t.skip('No Chrome on this machine');
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  let fail = true;
  const { page, close } = await open('shop-4', {}, async (p) => {
    await p.route('**/metrics', (route) => (fail ? route.abort() : route.continue()));
    await p.route(/\/compare$/, async (route) => {
      await held;
      await route.continue().catch(() => {});
    });
  });
  assert.ok(await page.locator('#check-search').isVisible());
  await tab(page, 'Compare').click();
  await page.getByText('Comparing the runs...').waitFor();
  await tab(page, 'Measured').click();
  const again = page.getByRole('button', { name: 'Try again' });
  await again.waitFor();
  fail = false;
  await again.click();
  await page.getByRole('heading', { name: 'Page by page' }).waitFor();

  release();
  await tab(page, 'Compare').click();
  await headline(page).waitFor();
  // The answer for one base is held while another is picked: only the last pick shows.
  let answer = () => {};
  const late = new Promise<void>((ok) => (answer = ok));
  await page.route(/base=shop-1$/, async (route) => {
    await late;
    await route.continue().catch(() => {});
  });
  await base(page).selectOption('shop-1');
  await page.getByText('Comparing the runs...').waitFor();
  await base(page).selectOption('shop-2');
  await page.locator('.summary-compare', { hasText: '2 Dec 2026' }).waitFor();
  answer();
  await page.waitForTimeout(400);
  assert.equal(await base(page).inputValue(), 'shop-2');
  assert.match(await page.locator('.summary-compare').innerText(), /2 Dec 2026/);
  await close();
});

test('a run in progress asks for no comparison until it finishes', async (t) => {
  if (!browser) return t.skip('No Chrome on this machine');
  const going = { status: 'running', pid: process.pid, finished_at: null, score: null };
  await writeRun('shop-6', 8, ['passed', 'passed', 'passed', 'passed'], { run: going });
  const marker = runningMarker(dir, 'shop-6');
  await mkdir(dirname(marker), { recursive: true });
  await writeFile(marker, String(process.pid));
  // The live frame the page shows of a run in progress: one transparent pixel.
  await writeFile(
    join(dir, '.live', 'latest.png'),
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      'base64'
    )
  );
  const asked: string[] = [];
  const { page, errors, close } = await open('shop-6', {}, async (p) =>
    p.on('request', (r) => /\/(metrics|compare)/.test(r.url()) && asked.push(r.url()))
  );
  assert.ok(await tab(page, 'Compare').isDisabled());
  assert.ok(await tab(page, 'Measured').isDisabled());
  assert.deepEqual(asked, []);
  await rm(marker);
  await writeRun('shop-6', 8, ['passed', 'passed', 'passed', 'passed']);
  await page.locator('.summary-compare').waitFor();
  assert.ok(await tab(page, 'Compare').isEnabled());
  assert.deepEqual(errors, []);
  await close();
  await rm(join(dir, 'runs', 'shop-6'), { recursive: true });
});

for (const [name, width] of [
  ['desktop', 1280],
  ['phone', 390],
] as const) {
  test(`the tabs fit a ${name} screen in light and dark`, async (t) => {
    if (!browser) return t.skip('No Chrome on this machine');
    for (const colorScheme of ['light', 'dark'] as const) {
      const { page, errors, close } = await open('shop-4', {
        viewport: { width, height: 844 },
        deviceScaleFactor: 2,
        colorScheme,
      });
      for (const id of ['compare', 'measured']) {
        await page.locator(`#tab-${id}`).click();
        await page.locator(`#panel-${id} .section`).first().waitFor();
        const [wide, view] = await page.evaluate(() => [
          document.documentElement.scrollWidth,
          document.documentElement.clientWidth,
        ]);
        assert.ok(wide! <= view!, `${id}: ${wide} wide in ${view}`);
        // The open tab is in sight in its own scrolling row.
        const box = (await page.locator(`#tab-${id}`).boundingBox())!;
        assert.ok(box.x >= 0 && box.x + box.width <= width, `${id}: tab at ${box.x}`);
        // Nothing in the panel is cut off at the side.
        const cut = await page.locator(`#panel-${id} *`).evaluateAll(
          (all, right) =>
            all.filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 1 && r.right > right + 1;
            }).length,
          width
        );
        assert.equal(cut, 0, `${id}: ${cut} elements past the edge`);
        if (SHOTS) {
          await mkdir(SHOTS, { recursive: true });
          const path = join(SHOTS, `${id}-${name}-${colorScheme}.png`);
          await page.screenshot({ path, fullPage: true });
        }
      }
      assert.deepEqual(errors, []);
      await close();
    }
  });
}

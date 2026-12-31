/**
 * The run report: findings with their screenshots, the journey drawn as a map
 * of pages, what changed since the run before, what the browser measured,
 * everything from the run escaped, and a cap on inlined pictures.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Comparison } from '../src/compare.ts';
import type { Run } from '../src/files.ts';
import type { Metric, PageAudit } from '../src/metrics.ts';
import { buildReport, journeyMap, journeySvg, type ActivityLine } from '../src/report.ts';

const run: Run = {
  format: 'aictors.run/1',
  id: '20260101-000000-checkout',
  runner: { kind: 'local', judged: false },
  status: 'completed',
  url: 'http://localhost:3000',
  started_at: '2026-01-01T00:00:00Z',
  finished_at: '2026-01-01T00:02:00Z',
  checklist: 'checkout',
  actor: 'visitor',
  checklist_snapshot: {
    checks: [
      { key: 'price', description: 'The price is shown <b>' },
      { key: 'pay', description: 'Pay works' },
    ],
  },
  results: [
    { check: 'price', status: 'passed', evidence: 'Shows "$5"', screenshot: 'shots/price.png' },
    { check: 'pay', status: 'failed', evidence: 'No pay button', screenshot: 'shots/pay.png' },
  ],
  score: { score: 50, outcome: 'failed' },
  summary: 'Pay is missing <script>alert(1)</script>',
  cloud: null,
} as Run;

const activity: ActivityLine[] = [
  { tool: 'start_run', text: 'Started' },
  { tool: 'navigate', input: { url: '/' }, page: { url: 'http://localhost:3000/', title: 'Home' } },
  {
    tool: 'click',
    page: { url: 'http://localhost:3000/cart', title: 'Cart' },
    shot: 'steps/0001.jpg',
  },
  { tool: 'click', page: { url: 'http://localhost:3000/cart', title: 'Cart' } },
  { tool: 'click', page: { url: 'http://localhost:3000/', title: 'Home' } },
  { tool: 'evaluate_check', input: { check: 'pay' } },
  { tool: 'finish_run', text: 'Finished: failed' },
];

test('journeyMap: pages in first-reached order, edges counted, steps per page', () => {
  const map = journeyMap(activity);
  assert.deepEqual(
    map.pages.map((p) => [p.url, p.visits, p.steps]),
    [
      ['http://localhost:3000/', 2, 1],
      ['http://localhost:3000/cart', 1, 2],
    ]
  );
  assert.deepEqual(map.edges, [
    { from: 0, to: 1, count: 1 },
    { from: 1, to: 0, count: 1 },
  ]);
  assert.equal(map.steps, 3);
  assert.equal(journeySvg({ pages: [], edges: [], steps: 0 }), '');
  assert.match(journeySvg(map), /<svg[^>]*aria-label/);
});

test('buildReport: findings first by severity, pictures inlined, run text escaped', async () => {
  const html = await buildReport({
    run,
    activity,
    actorName: 'First-time visitor',
    readImage: async (rel) => Buffer.from(`img:${rel}`),
  });
  assert.ok(html.indexOf('To fix (1)') < html.indexOf('Passed (1)'));
  assert.match(
    html,
    new RegExp(`data:image/png;base64,${Buffer.from('img:shots/pay.png').toString('base64')}`)
  );
  assert.match(html, /data:image\/jpeg;base64/);
  assert.match(html, /First-time visitor/);
  assert.ok(html.indexOf('To fix (1)') < html.indexOf('<h2>Journey'));
  assert.match(html, /class="stamp lead failed"/);
  assert.doesNotMatch(html, /<script>alert|<b>/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script|src="http|href="http/);
});

test('buildReport: a failed check with no fix shows its evidence, as an older run would', async () => {
  const html = await buildReport({ run, activity, readImage: async () => null });
  assert.doesNotMatch(html, /Suggested fix|Suggested by the actor/);
  assert.match(html, /<p>No pay button<\/p>/);
  // It is still on the list of what to fix, with its evidence labelled as evidence.
  assert.match(html, /<h2 class="sub">What to fix<\/h2>/);
  assert.match(
    html,
    /<li><a href="#check-pay">Pay works<\/a><br><span class="muted">Evidence: No pay button<\/span><\/li>/
  );
  assert.match(html, /id="check-pay"/);
  assert.match(html, /<dt>To fix<\/dt><dd>1<\/dd>/);
  // A check's stamp reads "Fix"; the run's outcome keeps the word in the file.
  assert.match(html, /Pay works <span class="stamp failed">Fix<\/span>/);
  assert.match(html, /<span class="stamp lead failed">failed<\/span>/);
});

test('buildReport: a failed check leads with its suggested fix, then the evidence', async () => {
  const fixed: Run = {
    ...run,
    results: [run.results[0]!, { ...run.results[1]!, fix: 'Add a pay button <b>' }],
  };
  const html = await buildReport({
    run: fixed,
    activity,
    readImage: async (rel) => Buffer.from(`img:${rel}`),
  });
  const card = html.slice(html.indexOf('id="check-pay"'));
  const at = [
    'Suggested fix',
    'Add a pay button &lt;b&gt;',
    '<p class="label">Evidence</p>',
    'No pay button',
    `data:image/png;base64,${Buffer.from('img:shots/pay.png').toString('base64')}`,
  ].map((part) => card.indexOf(part));
  assert.ok(at[0]! > 0);
  assert.deepEqual(
    at,
    [...at].sort((a, b) => a - b)
  );
  // The list of what to fix sits in the summary, above the findings.
  assert.ok(html.indexOf('What to fix') > 0);
  assert.ok(html.indexOf('What to fix') < html.indexOf('To fix (1)'));
  // Each line of it gives the fix, then the evidence it rests on.
  assert.match(
    html,
    /<li><a href="#check-pay">Pay works<\/a><br>Add a pay button &lt;b&gt;<br><span class="muted">Evidence: No pay button<\/span><\/li>/
  );
  assert.match(html, /Suggested by the actor from what it saw in this run\./);
  assert.doesNotMatch(html, /<b>/);
  assert.doesNotMatch(html, /<script|src="http|href="http/);
});

test('buildReport: on the list of what to fix, evidence is never read as a fix', async () => {
  const long = `The basket said "Delivery: calculated at the next step". ${'x'.repeat(300)}`;
  const html = await buildReport({
    run: {
      ...run,
      checklist_snapshot: {
        ...run.checklist_snapshot,
        checks: [
          ...run.checklist_snapshot.checks,
          { key: 'delivery', description: 'Delivery cost is shown' },
        ],
      },
      results: [
        { ...run.results[1]!, fix: 'Add a pay button.' },
        { check: 'delivery', status: 'failed', evidence: long },
      ],
    } as Run,
    activity,
    readImage: async () => null,
  });
  const list = html.slice(html.indexOf('<ol class="notes fixes">'), html.indexOf('</ol>'));
  const [, withFix, without] = list.split('<li>');
  // One with a fix: the fix in the page's ink, then the evidence, quieter.
  assert.match(
    withFix!,
    /Pay works<\/a><br>Add a pay button\.<br><span class="muted">Evidence: No pay button<\/span>/
  );
  // One without: the evidence alone, labelled and clipped, never in the fix's place.
  assert.match(
    without!,
    /Delivery cost is shown<\/a><br><span class="muted">Evidence: The basket said &quot;Delivery: calculated at the next step&quot;\. x+\.\.\.<\/span>/
  );
  assert.equal(without!.split('<br>').length, 2);
  assert.ok(without!.length < 400);
});

test('buildReport: a fix on a check that did not fail is not shown', async () => {
  const html = await buildReport({
    run: {
      ...run,
      results: [
        { ...run.results[0]!, fix: 'Make the price bigger.' },
        { check: 'pay', status: 'error', evidence: 'A bot check.', fix: 'Remove the bot check.' },
      ],
      score: { score: null, outcome: 'inconclusive' },
    },
    activity,
    readImage: async () => null,
  });
  assert.doesNotMatch(html, /Suggested fix|Make the price bigger|Remove the bot check|What to fix/);
  assert.match(html, /<dt>To fix<\/dt><dd>0<\/dd>/);
});

test('buildReport: a check key from a hosted run is escaped where it is linked', async () => {
  const html = await buildReport({
    run: {
      ...run,
      results: [
        { check: 'pay "now"', status: 'failed', evidence: 'No pay button', fix: 'Add one.' },
      ],
    },
    activity: [],
    readImage: async () => null,
  });
  assert.match(html, /<a href="#check-pay%20%22now%22">pay &quot;now&quot;<\/a><br>Add one\./);
  assert.match(html, /id="check-pay &quot;now&quot;"/);
});

test('buildReport: carries the Aictors lockup and favicon, loading nothing', async () => {
  const html = await buildReport({ run, activity, readImage: async () => null });
  assert.match(
    html,
    /<header><svg [^>]*class="steel"[\s\S]*?<\/svg><svg class="lockup"[^>]*aria-label="Aictors"/
  );
  assert.match(html, /<link rel="icon" href="data:image\/svg\+xml,/);
  assert.doesNotMatch(html, /url\((?!#)|@import|@font-face/);
});

test('buildReport: a picture past the size cap is left out, not truncated', async () => {
  const big = Buffer.alloc(12_000_001);
  const html = await buildReport({ run, activity, readImage: async () => big });
  assert.match(html, /Screenshot left out/);
  assert.doesNotMatch(html, /src="data:image/);
});

test('the report uses Studio totals and omits a score for unweighted checks', async () => {
  const sample: Run = {
    ...run,
    checklist_snapshot: {
      name: 'Visit <shop>',
      checks: [
        ...run.checklist_snapshot.checks,
        { ...run.checklist_snapshot.checks[0]!, key: 'extra' },
      ],
    },
    results: [...run.results, { check: 'extra', status: 'skipped', evidence: 'Optional' }],
    score: null,
  };
  const html = await buildReport({ run: sample, activity: [], readImage: async () => null });
  assert.match(html, /<h1>Visit &lt;shop&gt;/);
  assert.match(html, /Passed<\/dt><dd>1 of 2/);
  assert.doesNotMatch(html, /<dt>Score/);
});

test('buildReport: an inconclusive run is stamped so, with what was not judged', async () => {
  const html = await buildReport({
    run: {
      ...run,
      results: [run.results[0]!, { check: 'pay', status: 'error', evidence: 'A bot check.' }],
      score: { score: null, outcome: 'inconclusive' },
    },
    activity: [],
    readImage: async () => null,
  });
  assert.match(html, /<span class="stamp lead inconclusive">inconclusive<\/span>/);
  assert.match(html, /<dt>Not judged<\/dt><dd>1<\/dd>/);
});

const lower = { unit: 'count', better: 'lower' } as const;
const metrics: Metric[] = [
  { ...lower, key: 'steps', label: 'Steps', hint: 'Clicks and keys.', value: 3 },
  { ...lower, key: 'backtracks', label: 'Went back', hint: 'Returned to a page.', value: 7 },
  { ...lower, key: 'inputs', label: 'Fields filled', hint: 'Typed into.', value: null },
];

const audits: PageAudit[] = [
  {
    url: 'http://localhost:3000/cart',
    at: '2026-01-01T00:00:10Z',
    load: { ttfb_ms: 120, lcp_ms: null, cls: 0.02 },
    fields: { total: 6, required: 4 },
    issues: [
      { rule: 'region', impact: 'moderate', help: 'Content sits in landmarks', count: 2 },
      { rule: 'label', impact: 'critical', help: 'Fields have labels', count: 3 },
    ],
  },
  {
    url: 'http://localhost:3000/done',
    at: '2026-01-01T00:00:20Z',
    load: null,
    fields: { total: 0, required: 0 },
    issues: null,
  },
];

const comparison: Comparison = {
  base: { id: '20251231-000000-checkout', started_at: '2025-12-31T09:30:00Z' },
  run: { id: run.id, started_at: run.started_at },
  caveats: ['The two runs used different actors.'],
  headline: '1 broke (pay).',
  checks: [
    {
      key: 'pay',
      description: 'Pay works',
      before: 'passed',
      after: 'failed',
      change: 'broke',
      history: { passed: 4, judged: 5 },
    },
    {
      key: 'terms',
      description: 'Terms are linked',
      before: null,
      after: 'passed',
      change: 'new',
      history: { passed: 0, judged: 0 },
    },
    {
      key: 'price',
      description: 'Unchanged check',
      before: 'passed',
      after: 'passed',
      change: 'same',
      history: { passed: 5, judged: 5 },
    },
  ],
  metrics: [
    {
      ...lower,
      key: 'backtracks',
      label: 'Went back',
      hint: '',
      before: 1,
      after: 7,
      verdict: 'worse',
      range: { min: 0, max: 2, runs: 5 },
    },
    {
      ...lower,
      key: 'inputs',
      label: 'Fields filled',
      hint: '',
      before: 6,
      after: 5,
      verdict: 'unclear',
      range: null,
    },
  ],
  issues: [
    {
      rule: 'image-alt',
      impact: 'critical',
      help: 'Images have text',
      count: 1,
      page: 'http://localhost:3000/',
      change: 'resolved',
    },
    {
      rule: 'label',
      impact: 'serious',
      help: 'Fields have labels',
      count: 3,
      page: 'http://localhost:3000/cart',
      change: 'new',
    },
  ],
};

const text = (html: string) =>
  html
    .replace(/<style>[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

test('buildReport: what changed and what was measured sit between findings and journey', async () => {
  const html = await buildReport({
    run,
    activity,
    readImage: async () => null,
    metrics,
    audits,
    comparison,
  });
  const order = ['<h2>Passed (1)', '<h2>Compared with', '<h2>Measured', '<h2>Journey'];
  const at = order.map((h) => html.indexOf(h));
  assert.ok(at[0]! > 0);
  assert.deepEqual(
    at,
    [...at].sort((a, b) => a - b)
  );

  const words = text(html);
  assert.match(words, /1 broke \(pay\)\./);
  assert.match(words, /Before is run 20251231-000000-checkout, 31 December 2025.* 09:30 UTC/);
  assert.match(words, /The two runs used different actors\./);
  // A verdict in the before and after table keeps "Failed": "Fix" is for a
  // check's own card, and a check that failed before may pass now.
  assert.match(words, /Pay works Passed Failed Broke Passed 4 of 5 earlier runs/);
  assert.match(words, /Terms are linked - Passed New check - /);
  assert.doesNotMatch(words, /Unchanged check/);
  assert.match(words, /Went back 1 7 0 to 2 5 earlier runs Worse/);
  assert.match(words, /Fields filled 6 5 - Unclear/);
  // New problems come before resolved ones, whatever their impact.
  assert.match(words, /Fields have labels label New Serious 3 .*Images have text .* Resolved/);

  assert.match(words, /browser measured these numbers; the actor did not judge them/);
  assert.match(words, /find only some of the problems/);
  assert.match(words, /Went back Returned to a page\. 7/);
  assert.match(words, /Fields filled Typed into\. - /);
  // The summary at the top already gives the steps.
  assert.doesNotMatch(words, /Clicks and keys/);
  assert.match(words, /First response 0.1 s Main content shown - /);
  assert.match(words, /Form fields 6 \(4 required\)/);
  // Worst impact first.
  assert.match(words, /Fields have labels label Critical 3 Content sits in landmarks/);
  assert.match(words, /accessibility check could not run on this page/);

  // Every table has headings, and can be scrolled from the keyboard.
  const tables = html.match(/<table[\s\S]*?<\/table>/g)!;
  assert.equal(tables.length, 5);
  for (const t of tables) {
    assert.match(t, /<thead><tr><th scope="col"/);
    assert.match(t, /<tbody><tr><th scope="row"/);
  }
  assert.equal(html.match(/role="region" tabindex="0" aria-label="[^"]+"/g)!.length, 5);
});

test('buildReport: a check that was fixed reads Failed before, never a Fix stamp', async () => {
  const html = await buildReport({
    run: {
      ...run,
      results: [run.results[0]!, { ...run.results[1]!, status: 'passed', evidence: 'Paid.' }],
      score: { score: 1, outcome: 'passed' },
    },
    activity,
    readImage: async () => null,
    comparison: {
      ...comparison,
      headline: '1 fixed (pay).',
      checks: [{ ...comparison.checks[0]!, before: 'failed', after: 'passed', change: 'fixed' }],
    },
  });
  const row = html.slice(html.indexOf('<th scope="row">Pay works</th>'));
  assert.match(
    row.slice(0, row.indexOf('</tr>')),
    /<td><span class="stamp failed">Failed<\/span><\/td><td><span class="stamp passed">Passed<\/span><\/td><td>Fixed<\/td>/
  );
  // Nothing in this report is left to fix, so no stamp says so.
  assert.doesNotMatch(html, /<span class="stamp failed">Fix<\/span>/);
});

test('buildReport: sections with nothing to say are left out', async () => {
  const none = metrics.map((m) => ({ ...m, value: null }));
  for (const extra of [{}, { metrics: none, audits: [], comparison: null }, { audits: null }]) {
    const html = await buildReport({ run, activity, readImage: async () => null, ...extra });
    assert.doesNotMatch(html, /<h2>Measured|<h2>Compared|<table/);
  }
  const same = await buildReport({
    run,
    activity,
    readImage: async () => null,
    comparison: { ...comparison, caveats: [], checks: [], metrics: [], issues: [] },
  });
  assert.match(same, /Every check got the same verdict in both runs/);
  assert.doesNotMatch(same, /<table|What else was different|<h2>Measured/);
});

test('buildReport: nothing measured or compared can put markup in the page', async () => {
  const bad = '"><img src=x onerror=alert(1)><script>alert(1)</script>\'';
  /** Every string in a value replaced, including the ones a schema would have refused. */
  const poison = <T>(value: T): T =>
    (typeof value === 'string'
      ? bad
      : Array.isArray(value)
        ? value.map(poison)
        : value && typeof value === 'object'
          ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, poison(v)]))
          : value) as T;
  const units = <T extends { metrics: Array<{ unit: string }> }>(value: T): T => ({
    ...value,
    metrics: value.metrics.map((m) => ({ ...m, unit: 'count' })),
  });
  const html = await buildReport({
    run,
    activity,
    readImage: async () => null,
    audits: poison(audits),
    metrics: units({ metrics: poison(metrics) }).metrics,
    comparison: units(poison(comparison)),
  });
  assert.doesNotMatch(html, /<img|<script/);
  assert.match(html, /&quot;&gt;&lt;img src=x/);
});

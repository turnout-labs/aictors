/** Metrics: what a run's own files say about the journey and the pages. */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  type AuditIssue,
  formatMetric,
  measureRun,
  METRIC_KEYS,
  type MetricKey,
  type PageAudit,
} from '../src/metrics.ts';
import type { ActivityLine } from '../src/report.ts';

const at = (tool: string, path: string, waits?: unknown): ActivityLine =>
  ({
    tool,
    page: { url: `http://localhost:3000${path}`, title: path },
    ...(waits === undefined ? {} : { waits }),
  }) as ActivityLine;

const issue = (rule: string, impact: AuditIssue['impact']): AuditIssue => ({
  rule,
  impact,
  help: `Help for ${rule}`,
  count: 2,
});

const page = (path: string, rest: Partial<PageAudit> = {}): PageAudit => ({
  url: `http://localhost:3000${path}`,
  at: '2026-01-01T00:00:00Z',
  load: null,
  fields: { total: 0, required: 0 },
  issues: [],
  ...rest,
});

const values = (activity: ActivityLine[], audits: PageAudit[] | null = null) =>
  Object.fromEntries(measureRun(activity, audits).map((m) => [m.key, m.value])) as Record<
    MetricKey,
    number | null
  >;

const NOTHING = Object.fromEntries(METRIC_KEYS.map((key) => [key, null]));

test('measureRun: every metric in order, with a label and one sentence, recorded or not', () => {
  for (const metrics of [measureRun([], null), measureRun([at('click', '/')], [page('/')])]) {
    assert.deepEqual(
      metrics.map((m) => m.key),
      [...METRIC_KEYS]
    );
    for (const m of metrics) {
      assert.ok(m.label);
      assert.match(m.hint, /^[A-Z][^.]*\.$/);
    }
  }
});

test('measureRun: counts the journey', () => {
  const activity = [
    { tool: 'start_run', text: 'Started' },
    at('navigate', '/', [{ kind: 'navigation', ms: 400 }]),
    at('click', '/cart', [
      { kind: 'navigation', ms: 100 },
      { kind: 'load', ms: 50 },
    ]),
    at('type', '/cart'),
    at('form_input', '/cart'),
    at('click', '/'),
    at('read_page', '/', [{ kind: 'load', ms: 25 }]),
    at('click', '/cart'),
    { tool: 'evaluate_check', input: { check: 'pay' } },
  ];
  assert.deepEqual(values(activity), {
    ...NOTHING,
    steps: 5,
    pages: 2,
    backtracks: 2,
    inputs: 2,
    page_wait_ms: 575,
  });
});

test('measureRun: what was not recorded is null, never nought', () => {
  assert.deepEqual(values([]), NOTHING);
  // Revision 1: the steps are there, the pages are not.
  assert.deepEqual(values([{ tool: 'click' }, { tool: 'type' }], []), NOTHING);
  assert.equal(values([at('click', '/')]).page_wait_ms, null);
  assert.equal(values([at('click', '/', [])]).page_wait_ms, null);
  assert.equal(values([at('click', '/', [{ kind: 'load', ms: 0 }])]).page_wait_ms, 0);
});

test('measureRun: a corrupt activity line is passed over', () => {
  const corrupt = [
    null,
    7,
    [],
    { tool: 9, page: 'x' },
    { page: { url: 5 } },
    { page: null, waits: 'x' },
    { waits: [null, 3, { ms: 'long' }, { ms: -5 }, { ms: Infinity }] },
  ] as unknown as ActivityLine[];
  assert.deepEqual(values(corrupt), NOTHING);
  const mixed = values([...corrupt, at('click', '/', [{ ms: 30 }])]);
  assert.equal(mixed.steps, 1);
  assert.equal(mixed.page_wait_ms, 30);
});

test('measureRun: the worst page, and serious problems once per page and rule', () => {
  const load = (lcp_ms: number | null, cls: number | null) => ({ ttfb_ms: 10, lcp_ms, cls });
  const contrast = issue('color-contrast', 'serious');
  const measured = values(
    [],
    [
      page('/', {
        load: load(900, 0.2),
        issues: [contrast, contrast, issue('region', 'moderate')],
      }),
      page('/cart', { load: load(2100, null), issues: [contrast, issue('label', 'critical')] }),
      page('/pay', { issues: null }),
    ]
  );
  assert.deepEqual(measured, { ...NOTHING, lcp_ms: 2100, cls: 0.2, accessibility: 3 });

  assert.equal(values([], [page('/')]).accessibility, 0);
  assert.deepEqual(values([], [page('/', { issues: null, load: load(null, null) })]), NOTHING);
});

test('formatMetric', () => {
  for (const [unit, value, text] of [
    ['ms', 1849, '1.8 s'],
    ['ms', 0, '0.0 s'],
    ['score', 0.0213, '0.02'],
    ['count', 12, '12'],
    ['count', 0, '0'],
    ['ms', null, '-'],
  ] as const) {
    assert.equal(formatMetric({ unit }, value), text);
  }
});

test('measureRun: a page still loading when the actor moved on counts for nothing', () => {
  const load = { ttfb_ms: 10, lcp_ms: 9000, cls: 0.9 };
  const loading = page('/slow', { settled: false, load, issues: [issue('label', 'critical')] });
  assert.deepEqual(values([], [loading]), NOTHING);
  assert.equal(values([], [loading, page('/', { settled: true })]).accessibility, 0);
});

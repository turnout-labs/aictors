// What a run measured, as numbers worked out from its own files rather than
// judged by the model: how the journey went (activity.jsonl) and what each page
// was like (audits.json, written by audit.ts). Pure: no I/O, no model.

import { z } from 'zod';

import type { Run } from './files.ts';
import { type ActivityLine, journeyMap } from './report.ts';

export const IMPACTS = ['critical', 'serious', 'moderate', 'minor'] as const;

/** One accessibility rule a page breaks. No page text or markup is kept: runs are committed. */
export const AuditIssueSchema = z.object({
  /** axe-core's rule id, e.g. `color-contrast`. */
  rule: z.string(),
  impact: z.enum(IMPACTS),
  /** axe-core's own one-line help for the rule, never text from the page. */
  help: z.string(),
  /** How many elements break it. */
  count: z.int().min(1),
});
export type AuditIssue = z.infer<typeof AuditIssueSchema>;

/** One page of the product, measured once, just before the actor first acted on it. */
export const PageAuditSchema = z.object({
  /** Without query or fragment, as in activity.jsonl. */
  url: z.string(),
  at: z.string(),
  /** Load timings, or null when the page was reached without a document load (a client-side route). */
  load: z
    .object({
      ttfb_ms: z.number().nullable(),
      lcp_ms: z.number().nullable(),
      cls: z.number().nullable(),
    })
    .nullable(),
  /**
   * False when the page was still loading its content when the actor acted on
   * it. Its `lcp_ms`, `cls`, `fields` and `issues` are then null: half a page
   * would look fast and free of problems.
   */
  settled: z.boolean().optional(),
  /** Visible form fields, and how many of them are required. Null when not `settled`. */
  fields: z.object({ total: z.int(), required: z.int() }).nullable(),
  /** Null when the accessibility check could not run on this page. */
  issues: z.array(AuditIssueSchema).nullable(),
});
export type PageAudit = z.infer<typeof PageAuditSchema>;

/** `runs/<id>/audits.json`. Absent on runs made before it existed. */
export const AuditsSchema = z.object({
  format: z.literal('aictors.audits/1'),
  pages: z.array(PageAuditSchema),
});
export type Audits = z.infer<typeof AuditsSchema>;

export const METRIC_KEYS = [
  'steps',
  'pages',
  'backtracks',
  'inputs',
  'page_wait_ms',
  'lcp_ms',
  'cls',
  'accessibility',
] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

export type Metric = {
  key: MetricKey;
  /** For a person, e.g. "Went back". */
  label: string;
  /** One sentence on what it counts. */
  hint: string;
  /** Null when the run did not record it. */
  value: number | null;
  unit: 'count' | 'ms' | 'score';
  /** Whether a lower number is better; null when neither way is (pages visited). */
  better: 'lower' | null;
};

const DEFINITIONS: Record<MetricKey, Omit<Metric, 'key' | 'value'>> = {
  steps: {
    label: 'Steps',
    hint: 'Clicks, scrolls, key presses and fields it took to get through the checklist.',
    unit: 'count',
    better: 'lower',
  },
  pages: {
    label: 'Pages visited',
    hint: 'Different pages the actor was on.',
    unit: 'count',
    better: null,
  },
  backtracks: {
    label: 'Went back',
    hint: 'Times the actor returned to a page it had already been on.',
    unit: 'count',
    better: 'lower',
  },
  inputs: {
    label: 'Fields filled in',
    hint: 'Times the actor typed something or set a form field.',
    unit: 'count',
    better: 'lower',
  },
  page_wait_ms: {
    label: 'Waiting for pages',
    hint: 'Total time the actor spent waiting for pages to load.',
    unit: 'ms',
    better: 'lower',
  },
  lcp_ms: {
    label: 'Slowest main content',
    hint: 'How long the main content took to appear on the slowest page (Largest Contentful Paint).',
    unit: 'ms',
    better: 'lower',
  },
  cls: {
    label: 'Layout shift',
    hint: 'How much content jumped about while loading, on the worst page (Cumulative Layout Shift).',
    unit: 'score',
    better: 'lower',
  },
  accessibility: {
    label: 'Serious accessibility problems',
    hint: 'Critical and serious accessibility rules broken, counted once for each page.',
    unit: 'count',
    better: 'lower',
  },
};

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

const worst = (values: (number | null | undefined)[]): number | null => {
  const known = values.filter(isNumber);
  return known.length ? Math.max(...known) : null;
};

/** Every metric, in METRIC_KEYS order, whether or not the run recorded it. */
export function measureRun(activity: ActivityLine[], audits: PageAudit[] | null): Metric[] {
  const values = { ...journeyValues(activity), ...auditValues(audits ?? []) };
  return METRIC_KEYS.map((key) => ({ key, ...DEFINITIONS[key], value: values[key] }));
}

type JourneyKey = 'steps' | 'pages' | 'backtracks' | 'inputs' | 'page_wait_ms';

function journeyValues(activity: ActivityLine[]): Record<JourneyKey, number | null> {
  // The log is read from disk unvalidated: any line, and any field, may be another shape.
  const lines = activity.filter((line) => line && typeof line === 'object');
  const waits = lines
    .flatMap((line) => {
      const list = (line as { waits?: unknown }).waits;
      return Array.isArray(list) ? (list as unknown[]) : [];
    })
    .map((wait) => (wait as { ms?: unknown } | null)?.ms)
    .filter(isNumber);
  const page_wait_ms = waits.length ? waits.reduce((sum, ms) => sum + ms, 0) : null;
  // Before revision 2 no line says which page it was on, so nothing here is known.
  if (!lines.some((line) => typeof line.page?.url === 'string')) {
    return { steps: null, pages: null, backtracks: null, inputs: null, page_wait_ms };
  }
  const map = journeyMap(lines);
  return {
    steps: map.steps,
    pages: map.pages.length,
    backtracks: map.pages.reduce((sum, page) => sum + page.visits - 1, 0),
    inputs: lines.filter((line) => line.tool === 'type' || line.tool === 'form_input').length,
    page_wait_ms,
  };
}

function auditValues(audits: PageAudit[]): Record<Exclude<MetricKey, JourneyKey>, number | null> {
  // Half a page would look fast and free of problems.
  const pages = audits.filter((page) => page.settled !== false);
  const checked = pages.filter((page) => page.issues);
  const serious = new Set(
    checked.flatMap((page) =>
      page
        .issues!.filter((issue) => issue.impact === 'critical' || issue.impact === 'serious')
        .map((issue) => JSON.stringify([page.url, issue.rule]))
    )
  );
  return {
    lcp_ms: worst(pages.map((page) => page.load?.lcp_ms)),
    cls: worst(pages.map((page) => page.load?.cls)),
    accessibility: checked.length ? serious.size : null,
  };
}

/** `1.8 s`, `0.02`, `12`, or `-` for a value that was not recorded. */
export function formatMetric(metric: Pick<Metric, 'unit'>, value: number | null): string {
  if (value === null) return '-';
  if (metric.unit === 'ms') return `${(value / 1000).toFixed(1)} s`;
  return metric.unit === 'score' ? value.toFixed(2) : String(value);
}

/** A run with everything measured about it. */
export type MeasuredRun = { run: Run; metrics: Metric[]; audits: PageAudit[] | null };

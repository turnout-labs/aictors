// A run's findings as one self-contained HTML page: what to fix, then the
// verdicts with the suggested fix and the evidence the actor cited and the
// screenshot taken at that moment, what changed since the run before, what the browser measured, and the journey the
// actor took through the product drawn as a map of pages with the steps between
// them. It is built from the run's own files (run.json, activity.jsonl,
// audits.json, shots/, steps/) and opens offline, so it can be attached to a
// ticket or a pull request.
//
// Nothing here calls a model, and nothing in the page loads anything: images
// are inlined, there is no script, and every string from the run is escaped.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { iconSvg, lockupSvg, steelSvg } from './brand.ts';
import type { CheckChange, Comparison, MetricChange } from './compare.ts';
import { tallyRun, type Run } from './files.ts';
import { formatMetric, IMPACTS, type AuditIssue, type Metric, type PageAudit } from './metrics.ts';

/** One line of activity.jsonl, as much of it as the report reads. */
export type ActivityLine = {
  at?: string;
  tool?: string;
  input?: Record<string, unknown>;
  text?: string;
  ms?: number;
  page?: { url?: string; title?: string };
  shot?: string;
};

/** The pictures inlined stop here, so a long run stays a page a person can open and send. */
export const MAX_REPORT_IMAGE_BYTES = 12_000_000;
const MAX_STEP_PICTURES = 24;
const STEP_TOOLS = new Set(['click', 'type', 'form_input', 'key', 'scroll']);

const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
  );

const clip = (text: string, max: number): string => {
  const line = text.split('\n')[0] ?? '';
  return line.length > max ? `${line.slice(0, max - 3)}...` : line;
};

export type JourneyPage = { url: string; title: string; visits: number; steps: number };
export type JourneyEdge = { from: number; to: number; count: number };
export type JourneyMap = { pages: JourneyPage[]; edges: JourneyEdge[]; steps: number };

/**
 * The pages the actor was on, in the order it first reached them, and how it
 * moved between them. A page is its address without the query. A step that
 * leaves the page where it was counts as a step on that page.
 */
export function journeyMap(activity: ActivityLine[]): JourneyMap {
  const pages: JourneyPage[] = [];
  const edges = new Map<string, JourneyEdge>();
  let current = -1;
  let steps = 0;
  const arrive = (url: string, title: string) => {
    let index = pages.findIndex((p) => p.url === url);
    if (index < 0) {
      pages.push({ url, title, visits: 0, steps: 0 });
      index = pages.length - 1;
    }
    const page = pages[index]!;
    if (title && !page.title) page.title = title;
    if (index !== current) {
      page.visits += 1;
      if (current >= 0) {
        const key = `${current}>${index}`;
        const edge = edges.get(key) ?? { from: current, to: index, count: 0 };
        edge.count += 1;
        edges.set(key, edge);
      }
      current = index;
    }
  };
  for (const line of activity) {
    const where = line.page?.url;
    if (where && (line.tool === 'navigate' || STEP_TOOLS.has(line.tool ?? ''))) {
      arrive(where, line.page?.title ?? '');
    }
    if (STEP_TOOLS.has(line.tool ?? '')) {
      steps += 1;
      if (current >= 0) pages[current]!.steps += 1;
    }
  }
  return { pages, edges: [...edges.values()], steps };
}

const COLUMN = 220;
const ROW = 96;
const NODE_W = 188;
const NODE_H = 56;

/** The map as inline SVG: pages in a left to right snake, arrows labelled with how often. */
export function journeySvg(map: JourneyMap): string {
  if (map.pages.length === 0) return '';
  const perRow = 4;
  const at = (i: number) => ({
    x: 16 + (i % perRow) * COLUMN,
    y: 16 + Math.floor(i / perRow) * ROW,
  });
  const rows = Math.ceil(map.pages.length / perRow);
  const width = 32 + Math.min(map.pages.length, perRow) * COLUMN - (COLUMN - NODE_W);
  const height = 32 + (rows - 1) * ROW + NODE_H;
  const arrows = map.edges
    .map((e) => {
      const a = at(e.from);
      const b = at(e.to);
      const ax = a.x + NODE_W / 2;
      const ay = a.y + NODE_H / 2;
      const bx = b.x + NODE_W / 2;
      const by = b.y + NODE_H / 2;
      const back = e.to < e.from;
      const bend = back ? 28 : 0;
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2 + (back ? -bend : 0);
      const label = e.count > 1 ? `<text x="${mx}" y="${my - 4}" class="n">x${e.count}</text>` : '';
      return `<path d="M${ax} ${ay} Q${mx} ${my} ${bx} ${by}" class="edge${back ? ' back' : ''}" marker-end="url(#a)"/>${label}`;
    })
    .join('');
  const nodes = map.pages
    .map((p, i) => {
      const { x, y } = at(i);
      let path = p.url;
      try {
        const u = new URL(p.url);
        path = u.pathname === '/' ? u.host : u.pathname;
      } catch {
        // A non-URL address is shown as it is.
      }
      return `<g><rect x="${x}" y="${y}" width="${NODE_W}" height="${NODE_H}" class="node"/><text x="${x + 12}" y="${y + 22}" class="t">${esc(clip(p.title || path, 24))}</text><text x="${x + 12}" y="${y + 42}" class="s">${esc(clip(path, 26))} · ${p.steps} step${p.steps === 1 ? '' : 's'}</text><circle cx="${x + NODE_W - 14}" cy="${y + 14}" r="9" class="badge"/><text x="${x + NODE_W - 14}" y="${y + 18}" class="b">${i + 1}</text></g>`;
    })
    .join('');
  return `<svg viewBox="0 0 ${width} ${height}" width="${width}" role="img" aria-label="Pages the actor visited, in order">
<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="head"/></marker></defs>
${arrows}${nodes}</svg>`;
}

type Reader = (rel: string) => Promise<Buffer | null>;

/** Reads under a run's folder; a name that climbs out of it, or is missing, is null. */
export function runFileReader(root: string, id: string): Reader {
  const base = join(root, 'runs', id);
  return async (rel) => {
    if (!/^(shots|steps)\/[\w.-]+\.(png|jpg)$/.test(rel)) return null;
    return readFile(join(base, rel)).catch(() => null);
  };
}

const STATUS_ORDER = ['failed', 'error', 'passed', 'informational', 'skipped'] as const;
// A check's stamp. A failed check reads "Fix"; a run's outcome keeps "failed",
// which the lead stamp prints from the run itself.
const STATUS_LABEL: Record<string, string> = {
  failed: 'Fix',
  error: 'Not judged',
  passed: 'Passed',
  informational: 'Informational',
  skipped: 'Skipped',
};
/** The heading over a group of findings, which counts them: "To fix (2)". */
const GROUP_LABEL: Record<string, string> = { ...STATUS_LABEL, failed: 'To fix' };
/**
 * A verdict in a before and after table keeps the word the files use. "Fix" is
 * a call to action, and a check that failed before may pass now.
 */
const VERDICT_LABEL: Record<string, string> = { ...STATUS_LABEL, failed: 'Failed' };

// The Aictors brand (docs/brand.md): the same tokens and type stacks as
// ui.html, with the steel surface behind the header. Nothing is loaded, so every
// face is a system stack. Dark follows the screen only, so a printed report
// stays graphite on white.
const CSS = `
/* brand-tokens:start */:root{color-scheme:light dark;--graphite:#151615;--steel:#4b504f;--mist:#adb2b1;--aluminium:#d5d8d7;--white:#f4f5f4;--fail:#b42318;--background:light-dark(var(--white),var(--graphite));--foreground:light-dark(var(--graphite),var(--white));--panel:light-dark(var(--aluminium),var(--graphite));--card:light-dark(#fcfcfc,#1d1f1e);--secondary:light-dark(#e6e8e7,#262827);--secondary-foreground:var(--foreground);--muted:light-dark(#e6e8e7,#262827);--muted-foreground:light-dark(var(--steel),var(--mist));--accent:light-dark(#e0e3e2,#303332);--accent-foreground:var(--foreground);--primary:light-dark(var(--graphite),var(--white));--primary-foreground:light-dark(var(--white),var(--graphite));--primary-hover:light-dark(#363938,var(--aluminium));--destructive:light-dark(var(--fail),#f2786f);--border:light-dark(#cdd1d0,#363938);--input:light-dark(#6c7271,#858b8a);--ring:var(--foreground);--success:var(--foreground);--success-ink:var(--foreground);--warning:light-dark(#8b918f,#858b8a);--warning-ink:var(--muted-foreground);--font-sans:'Funnel Sans',ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--font-display:'Funnel Display',var(--font-sans);--font-mono:ui-monospace,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace;--tracking-display:-0.03em;--tracking-heading:-0.02em;--tracking-stamp:0;--type-ui:400 0.875rem/1.5 var(--font-sans);--space-1:0.25rem;--space-2:0.5rem;--space-3:0.75rem;--space-4:1rem;--space-6:1.5rem;--space-8:2rem;--control-sm:2rem;--control-md:2.5rem;--control-lg:2.875rem;--radius-page:0;--radius-stamp:0;--radius-md:0;--radius-lg:0;--ease-snap:cubic-bezier(0.23,1,0.32,1);--ease-glide:cubic-bezier(0.77,0,0.175,1);--ease-drawer:cubic-bezier(0.32,0.72,0,1);--duration-press:140ms;--duration-quick:180ms;--duration-base:250ms;--duration-slow:360ms;}.stamp{display:inline-block;flex:none;vertical-align:middle;font:500 0.8125rem/1 var(--font-sans);letter-spacing:var(--tracking-stamp);padding:5px 8px;border:1px solid currentColor;border-radius:var(--radius-stamp);background:var(--card);}.run-sheet{background:var(--card);border:1px solid var(--border);border-radius:var(--radius-lg);padding:clamp(var(--space-4),3vw,var(--space-6));font-variant-numeric:tabular-nums;}.run-sheet .stamp.lead{font-size:0.9375rem;padding:0.4375rem 0.75rem;}.meter{display:flex;height:var(--space-1);gap:2px;overflow:hidden;background:var(--muted);}.meter .passed{background:var(--success);}.meter .failed{background:var(--destructive);}.meter .error{background:var(--warning);}.stamp::first-letter{text-transform:uppercase;}.stamp.failed,.stamp.fail{background:var(--destructive);border-color:var(--destructive);color:var(--card);}.steel{display:block;position:absolute;inset:0;width:100%;height:100%;pointer-events:none;}.btn.primary{background:var(--primary);color:var(--primary-foreground);border-color:var(--primary);}.btn.primary:hover:not(:disabled){background:var(--primary-hover);color:var(--primary-foreground);}@media (prefers-reduced-motion:reduce){.btn:active{transform:none !important;}}@media (prefers-contrast:more){.steel{display:none;}}@media print{:root{color-scheme:light;}}/* brand-tokens:end */
*{box-sizing:border-box}
body{font:15px/1.5 var(--font-sans);margin:0;background:var(--background);color:var(--foreground);-webkit-font-smoothing:antialiased}
main{overflow-wrap:anywhere;max-width:960px;margin:0 auto;padding:32px 20px 64px}
header{position:relative;display:grid;align-content:end;gap:8px;min-height:168px;padding:24px;margin-bottom:32px;border:1px solid var(--border);overflow:hidden}
header>:not(.steel){position:relative}
header .lockup{display:block;height:28px}
header span,footer{font:14px var(--font-sans);color:var(--muted-foreground)}
h1,h2,h3{font-weight:400;text-wrap:balance}
h1,h2,dd{font-family:var(--font-display);letter-spacing:var(--tracking-heading)}
h1{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:var(--space-3);font-weight:400;font-size:36px;line-height:1.15;margin:0}h2{font-size:22px;margin:32px 0 12px}
.muted{color:var(--muted-foreground)}
.run-sheet p{margin:var(--space-3) 0 0;max-width:76ch}.run-sheet .muted{font-size:14px}.run-sheet .meter{margin-block:var(--space-4)}
.passed{color:var(--success-ink)}.failed{color:var(--destructive)}.skipped{color:var(--muted-foreground)}.error,.inconclusive{color:var(--warning-ink)}.informational{color:var(--primary)}
.card{background:var(--card);border:1px solid var(--border);padding:var(--space-4);margin:var(--space-3) 0}
.card h3{display:flex;align-items:baseline;flex-wrap:wrap;gap:var(--space-2);font-size:16px;font-weight:500;margin:0 0 6px}.card p{margin:6px 0}
.card img{max-width:100%;border:1px solid var(--border);border-radius:var(--radius-page);margin-top:8px}
.card .label{font:500 11px/1 var(--font-sans);letter-spacing:.12em;text-transform:uppercase;color:var(--muted-foreground);margin:var(--space-3) 0 var(--space-1)}
.card .fix-text{font-size:17px;max-width:76ch}
.fixes li{margin:var(--space-2) 0}.fixes a{color:inherit;text-underline-offset:.2em}
.map{overflow-x:auto;background:var(--card);border:1px solid var(--border);border-radius:var(--radius-lg);padding:8px}
.node{fill:var(--muted);stroke:var(--border)}.t{font:500 13px var(--font-sans);fill:var(--foreground)}.s,.n{font:11px var(--font-mono);fill:var(--muted-foreground)}
.edge{fill:none;stroke:var(--muted-foreground);stroke-width:1.5}.edge.back{stroke-dasharray:4 3}.head{fill:var(--muted-foreground)}
.badge{fill:var(--primary)}.b{font: 500 11px var(--font-mono);fill:var(--primary-foreground);text-anchor:middle}
ol.rail{list-style:none;margin:0;padding:0 0 0 20px;border-left:2px solid var(--border)}
ol.rail li{margin:0 0 14px;position:relative}ol.rail li::before{content:"";position:absolute;left:-26px;top:6px;width:10px;height:10px;border-radius:50%;background:var(--muted-foreground)}
ol.rail li.check::before{background:var(--warning)}ol.rail li.check.skipped::before{background:var(--muted-foreground)}ol.rail li.check.passed::before{background:var(--success)}ol.rail li.check.failed::before{background:var(--destructive)}ol.rail li.check.informational::before{background:var(--primary)}
ol.rail li.check{color:var(--foreground)}
ol.rail img{display:block;max-width:min(100%,240px);border:1px solid var(--border);border-radius:var(--radius-page);margin-top:6px}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,7rem),1fr));gap:var(--space-4);margin:var(--space-4) 0 0}dt{font:500 13px/1.4 var(--font-sans)}dd{margin:0;font-size:26px;font-weight:400}
.scroll{overflow-x:auto;background:var(--card);border:1px solid var(--border);margin:var(--space-3) 0}.scroll:focus-visible{outline:2px solid var(--ring);outline-offset:2px}
table{width:100%;min-width:var(--table,0);border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums;overflow-wrap:break-word}
th,td{padding:10px 12px;text-align:left;vertical-align:top;border-top:1px solid var(--border)}thead th{border-top:0;font-weight:500;white-space:nowrap}tbody th{font-weight:400;width:34%;min-width:9rem}.where{min-width:11rem;overflow-wrap:anywhere}tbody th:has(+td:last-child){width:auto}td .stamp{white-space:nowrap}td.num,th.num{text-align:right;white-space:nowrap}
td small,th small{display:block;font-size:13px;color:var(--muted-foreground)}td strong{font-weight:500}code{font:13px var(--font-mono)}
.sub{font-size:16px;font-weight:500;margin:24px 0 8px}.sub+.scroll{margin-top:0}.lead-line{font-size:17px;margin:0 0 8px}.notes{margin:8px 0;padding-left:20px}
.page dl{margin:var(--space-3) 0}.page dd{font-size:18px}.page .scroll{margin-bottom:0}
@media(max-width:480px){main{padding:16px}header{margin-bottom:16px}h1{font-size:28px}}
footer{margin-top:48px;padding-top:16px;border-top:1px solid var(--border)}
@media print{body{background:#fff;print-color-adjust:exact;-webkit-print-color-adjust:exact}.card,li,tr{break-inside:avoid}.card.page{break-inside:auto}h2,h3{break-after:avoid}.scroll{overflow:visible}table{min-width:0}}
`;

function duration(run: Run): string {
  if (!run.started_at || !run.finished_at) return '-';
  const s = Math.max(0, (Date.parse(run.finished_at) - Date.parse(run.started_at)) / 1000);
  return s < 90 ? `${Math.round(s)}s` : `${Math.round(s / 60)} min`;
}

/** A verdict in the comparison table: see VERDICT_LABEL. */
const stamp = (status: string): string =>
  `<span class="stamp ${esc(status)}">${esc(VERDICT_LABEL[status] ?? status)}</span>`;

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** `1 January 2026, 09:30 UTC`, or nothing for a time that was not recorded. */
function when(at: string | null): string {
  const time = Date.parse(at ?? '');
  if (Number.isNaN(time)) return '';
  const format: Intl.DateTimeFormatOptions = { dateStyle: 'long', timeStyle: 'short' };
  return `${new Date(time).toLocaleString('en-GB', { ...format, timeZone: 'UTC' })} UTC`;
}

/**
 * A table that scrolls sideways, by keyboard too, rather than squeezing its
 * words. `label` is escaped here; the headings and cells arrive as HTML.
 */
function table(label: string, minWidth: string, head: string, rows: string[]): string {
  return (
    `<div class="scroll" role="region" tabindex="0" aria-label="${esc(label)}">` +
    `<table style="--table:${minWidth}"><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
  );
}

const heads = (...names: string[]): string =>
  names.map((n) => `<th scope="col">${n}</th>`).join('');
const numHead = (name: string): string => `<th scope="col" class="num">${name}</th>`;

const CHANGE_LABEL: Record<CheckChange['change'], string> = {
  fixed: 'Fixed',
  broke: 'Broke',
  changed: 'Changed',
  same: 'No change',
  new: 'New check',
  removed: 'No longer in the checklist',
  reworded: 'Reworded, so the two verdicts cannot be compared',
};

/** A number's change in words. Red is kept for failures, so a worse number is not coloured. */
function verdictWords(m: MetricChange): string {
  if (m.before === null || m.after === null) return 'Not recorded in both runs';
  const words: Record<MetricChange['verdict'], string> = {
    better: '<strong>Better</strong>',
    worse: '<strong>Worse</strong>',
    same: 'No change',
    usual: 'Within the usual range',
    unclear: 'Unclear',
    none: 'Neither better nor worse',
  };
  return words[m.verdict] ?? '-';
}

const byImpact = (a: AuditIssue, b: AuditIssue): number =>
  IMPACTS.indexOf(a.impact) - IMPACTS.indexOf(b.impact);

const impactLabel = (impact: string): string =>
  esc(impact.charAt(0).toUpperCase() + impact.slice(1));

const problem = (issue: AuditIssue): string =>
  `<th scope="row">${esc(issue.help)}<small><code>${esc(issue.rule)}</code></small></th>`;

function comparisonSection(c: Comparison): string {
  const checks = c.checks.filter((k) => k.change !== 'same');
  const metrics = c.metrics.filter((m) => m.before !== null || m.after !== null);
  const issues = [...c.issues].sort(
    (a, b) => Number(a.change === 'resolved') - Number(b.change === 'resolved') || byImpact(a, b)
  );
  const audited = c.metrics.some(
    (m) => m.key === 'accessibility' && m.before !== null && m.after !== null
  );
  const base = [`run ${c.base.id}`, when(c.base.started_at)].filter(Boolean).join(', ');
  return [
    '<h2>Compared with the run before</h2>',
    `<p class="lead-line">${esc(c.headline)}</p><p class="muted">Before is ${esc(base)}. After is this run.</p>`,
    c.caveats.length
      ? `<h3 class="sub">What else was different</h3><ul class="notes">${c.caveats.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
      : '',
    '<h3 class="sub">Checks that changed</h3>',
    checks.length
      ? table(
          'Checks that changed',
          '36rem',
          heads('Check', 'Before', 'After', 'Change', 'Earlier runs'),
          checks.map(
            (k) =>
              `<tr><th scope="row">${esc(k.description)}</th><td>${k.before ? stamp(k.before) : '-'}</td><td>${k.after ? stamp(k.after) : '-'}</td>` +
              `<td>${esc(CHANGE_LABEL[k.change] ?? k.change)}</td>` +
              `<td>${k.history.judged ? `Passed ${esc(k.history.passed)} of ${esc(k.history.judged)} earlier ${k.history.judged === 1 ? 'run' : 'runs'}` : '-'}</td></tr>`
          )
        )
      : '<p class="muted">Every check got the same verdict in both runs.</p>',
    metrics.length
      ? '<h3 class="sub">Numbers</h3>' +
        table(
          'Numbers, before and after',
          '36rem',
          `${heads('Measure')}${numHead('Before')}${numHead('After')}${heads('Usual range', 'Verdict')}`,
          metrics.map(
            (m) =>
              `<tr><th scope="row">${esc(m.label)}</th><td class="num">${esc(formatMetric(m, m.before))}</td><td class="num">${esc(formatMetric(m, m.after))}</td>` +
              `<td>${m.range ? `${esc(formatMetric(m, m.range.min))} to ${esc(formatMetric(m, m.range.max))}<small>${esc(plural(m.range.runs, 'earlier run'))}</small>` : '-'}</td>` +
              `<td>${verdictWords(m)}</td></tr>`
          )
        ) +
        '<p class="muted">Two runs of the same product differ a little, so a number is better or worse only when it moves well outside its usual range, which allows for chance. Unclear means there were too few earlier runs like this one, with the same results, to know that range, that the two runs did not cover the same ground, or that the change may be down to chance.</p>'
      : '',
    issues.length
      ? '<h3 class="sub">Accessibility problems, new and resolved</h3>' +
        table(
          'Accessibility problems, new and resolved',
          '36rem',
          `${heads('Problem', 'Change', 'Impact')}${numHead('Elements')}${heads('Page')}`,
          issues.map(
            (i) =>
              `<tr>${problem(i)}<td>${{ new: 'New', resolved: 'Resolved', varies: 'Comes and goes' }[i.change]}</td><td>${impactLabel(i.impact)}</td><td class="num">${esc(i.count)}</td><td class="where">${esc(i.page)}</td></tr>`
          )
        )
      : audited
        ? '<p class="muted">No accessibility problem came or went on the pages measured in both runs.</p>'
        : '',
  ].join('');
}

function pageCard(page: PageAudit): string {
  const ms = (value: number | null | undefined) => esc(formatMetric({ unit: 'ms' }, value ?? null));
  const { total, required } = page.fields ?? { total: '-', required: 0 };
  const loading = page.settled === false;
  const issues = page.issues && [...page.issues].sort(byImpact);
  return (
    `<div class="card page"><h3>${esc(page.url)}</h3>` +
    `<dl><div><dt>First response</dt><dd>${ms(page.load?.ttfb_ms)}</dd></div>` +
    `<div><dt>Main content shown</dt><dd>${ms(page.load?.lcp_ms)}</dd></div>` +
    `<div><dt>Layout shift</dt><dd>${esc(formatMetric({ unit: 'score' }, page.load?.cls ?? null))}</dd></div>` +
    `<div><dt>Form fields</dt><dd>${esc(total)}${page.fields?.total ? ` (${esc(required)} required)` : ''}</dd></div></dl>` +
    (page.load
      ? ''
      : '<p class="muted">The actor got here without a full page load, so there are no load numbers.</p>') +
    (loading
      ? '<p class="muted">This page was still loading when the actor went on, so its numbers are left out.</p>'
      : !issues
        ? '<p class="muted">The accessibility check could not run on this page.</p>'
        : issues.length === 0
          ? '<p class="muted">The automated check found no accessibility problems.</p>'
          : table(
              `Accessibility problems on ${page.url}`,
              '17rem',
              `${heads('Problem', 'Impact')}${numHead('Elements')}`,
              issues.map(
                (i) =>
                  `<tr>${problem(i)}<td>${impactLabel(i.impact)}</td><td class="num">${esc(i.count)}</td></tr>`
              )
            )) +
    '</div>'
  );
}

/** Already in the summary at the top, so the table does not say them again. */
const IN_SUMMARY = new Set<string>(['steps', 'pages']);

function measuredSection(metrics: Metric[], audits: PageAudit[]): string {
  const rows = metrics.filter((m) => !IN_SUMMARY.has(m.key));
  const recorded = rows.some((m) => m.value !== null);
  if (!recorded && audits.length === 0) return '';
  return [
    '<h2>Measured</h2>',
    '<p class="muted">The browser measured these numbers; the actor did not judge them, and automated accessibility checks find only some of the problems people meet.</p>',
    recorded
      ? table(
          'Measured across the run',
          '0',
          `${heads('Measure')}${numHead('This run')}`,
          rows.map(
            (m) =>
              `<tr><th scope="row">${esc(m.label)}<small>${esc(m.hint)}</small></th><td class="num">${esc(formatMetric(m, m.value))}</td></tr>`
          )
        )
      : '',
    audits.length ? `<h3 class="sub">Page by page</h3>${audits.map(pageCard).join('')}` : '',
  ].join('');
}

/**
 * The report. `readImage` is how pictures are fetched, so tests need no files;
 * past MAX_REPORT_IMAGE_BYTES a picture is left out and its place says so.
 */
export async function buildReport(options: {
  run: Run;
  activity: ActivityLine[];
  actorName?: string | null;
  readImage: Reader;
  metrics?: Metric[] | null;
  audits?: PageAudit[] | null;
  /** Against the run before. Null when this is the first run of its checklist. */
  comparison?: Comparison | null;
}): Promise<string> {
  const { run, activity, readImage } = options;
  const checks = new Map(run.checklist_snapshot.checks.map((c) => [c.key, c]));
  let budget = MAX_REPORT_IMAGE_BYTES;
  const picture = async (rel: string | undefined, alt: string): Promise<string> => {
    if (!rel) return '';
    const data = await readImage(rel);
    if (!data) return '';
    if (data.length > budget)
      return '<p class="muted">Screenshot left out to keep this page small.</p>';
    budget -= data.length;
    const type = rel.endsWith('.png') ? 'image/png' : 'image/jpeg';
    return `<img alt="${esc(alt)}" src="data:${type};base64,${data.toString('base64')}">`;
  };

  const counts = new Map<string, number>();
  for (const r of run.results) counts.set(r.status, (counts.get(r.status) ?? 0) + 1);
  const outcome = run.score?.outcome ?? 'inconclusive';
  const title =
    typeof run.checklist_snapshot.name === 'string' ? run.checklist_snapshot.name : run.checklist;
  const tally = tallyRun(run);
  const meter = ['passed', 'failed', 'error']
    .map((status) => {
      const n = counts.get(status);
      return n ? `<span class="${status}" style="flex:${n}"></span>` : '';
    })
    .join('');

  const findings: string[] = [];
  for (const status of STATUS_ORDER) {
    const group = run.results.filter((r) => r.status === status);
    if (group.length === 0) continue;
    const cards: string[] = [];
    for (const r of group) {
      const check = checks.get(r.check);
      // A failed check leads with what to change, labelled as a suggestion,
      // then what the actor saw. With no fix, the evidence as before.
      const fix = status === 'failed' && r.fix ? r.fix : '';
      cards.push(
        `<div class="card" id="check-${esc(r.check)}"><h3>${esc(check?.description ?? r.check)} <span class="stamp ${status}">${STATUS_LABEL[status]}</span></h3>` +
          (fix
            ? `<p class="label">Suggested fix</p><p class="fix-text">${esc(fix)}</p><p class="label">Evidence</p>`
            : '') +
          `<p>${esc(r.evidence)}</p>` +
          (r.locator?.text ? `<p class="muted">Cited: "${esc(r.locator.text)}"</p>` : '') +
          (await picture(r.screenshot, `Screenshot for ${r.check}`)) +
          '</div>'
      );
    }
    findings.push(`<h2>${GROUP_LABEL[status]} (${group.length})</h2>${cards.join('')}`);
  }

  // The list a person acts on: every failed check, each going to its card. The
  // fix when there is one, then the start of the evidence, labelled and quieter,
  // so a suggestion is never read without what it rests on. One without a fix,
  // from an older run or a cloud run, has the evidence line alone.
  const toFix = run.results.filter((r) => r.status === 'failed');
  const whatToFix = toFix.length
    ? `<h2 class="sub">What to fix</h2><ol class="notes fixes">${toFix
        .map(
          (r) =>
            `<li><a href="#check-${esc(encodeURIComponent(r.check))}">${esc(checks.get(r.check)?.description ?? r.check)}</a><br>${r.fix ? `${esc(r.fix)}<br>` : ''}<span class="muted">Evidence: ${esc(clip(r.evidence, 220))}</span></li>`
        )
        .join('')}</ol>` +
      (toFix.some((r) => r.fix)
        ? '<p class="muted">Suggested by the actor from what it saw in this run. Read each against its evidence.</p>'
        : '')
    : '';

  const map = journeyMap(activity);
  // The rail: pages opened, the steps between them (a few with pictures) and each verdict.
  const rail: string[] = [];
  let pictures = 0;
  for (const line of activity) {
    const tool = line.tool ?? '';
    if (tool === 'start_run') {
      rail.push(`<li>${esc(clip(line.text ?? 'Started', 160))}</li>`);
    } else if (tool === 'navigate') {
      rail.push(`<li>Opened ${esc(String(line.input?.url ?? 'a page'))}</li>`);
    } else if (STEP_TOOLS.has(tool)) {
      const shot =
        line.shot && pictures < MAX_STEP_PICTURES ? await picture(line.shot, `After ${tool}`) : '';
      if (shot) pictures += 1;
      rail.push(
        `<li>${esc(tool)}${line.page?.title ? ` on ${esc(clip(line.page.title, 60))}` : ''}${shot}</li>`
      );
    } else if (tool === 'evaluate_check') {
      const key = String(line.input?.check ?? '');
      const result = run.results.find((r) => r.check === key);
      if (result) {
        rail.push(
          `<li class="check ${result.status}"><span class="stamp ${result.status}">${STATUS_LABEL[result.status]}</span> ${esc(checks.get(key)?.description ?? key)}</li>`
        );
      }
    } else if (tool === 'finish_run' || tool === 'stop') {
      rail.push(`<li>${esc(clip(line.text ?? 'Finished', 160))}</li>`);
    }
  }

  return `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} - run ${esc(run.id)} - Aictors</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(iconSvg())}"><style>${CSS}</style></head>
<body><main>
<header>${steelSvg()}${lockupSvg()}<span>Run report</span></header>
<section class="run-sheet" aria-label="Run summary">
<h1>${esc(title)} <span class="stamp lead ${outcome}">${esc(outcome)}</span></h1>
<p class="muted">Run ${esc(run.id)} · ${esc(options.actorName ?? run.actor)} · ${esc(run.url)}${run.runner.kind === 'local' ? ' · self-judged by the actor' : ''}</p>
<dl>${run.score?.score == null ? '' : `<div><dt>Score</dt><dd>${esc(run.score.score)}${run.score.unit ? ` ${esc(run.score.unit)}` : ''}</dd></div>`}
<div><dt>Passed</dt><dd>${tally.passed} of ${tally.total}</dd></div>
<div><dt>To fix</dt><dd>${counts.get('failed') ?? 0}</dd></div>
${counts.has('error') ? `<div><dt>Not judged</dt><dd>${counts.get('error')}</dd></div>` : ''}
<div><dt>Duration</dt><dd>${esc(duration(run))}</dd></div>
<div><dt>Pages visited</dt><dd>${map.pages.length}</dd></div>
<div><dt>Browser steps</dt><dd>${map.steps}</dd></div></dl>
${meter ? `<div class="meter" aria-hidden="true">${meter}</div>` : ''}
${run.summary ? `<p>${esc(run.summary)}</p>` : ''}
${whatToFix}
</section>
${findings.join('')}
${options.comparison ? comparisonSection(options.comparison) : ''}
${measuredSection(options.metrics ?? [], options.audits ?? [])}
<h2>Journey</h2>
${map.pages.length ? `<div class="map">${journeySvg(map)}</div>` : '<p class="muted">No pages were recorded for this run.</p>'}
${rail.length ? `<h2>Step by step</h2><ol class="rail">${rail.join('')}</ol>` : ''}
<footer>Made with Aictors Studio · github.com/turnout-labs/aictors</footer>
</main></body></html>`;
}

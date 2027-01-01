// Two runs of one checklist, side by side: which checks were fixed or broke,
// which numbers moved, and which accessibility problems came or went. The actor
// is a model, so two runs of an unchanged product differ too: a number counts as
// better or worse only when the run before was in the range that like runs predict
// and this one is not. Pure: no I/O.

import type { Check, Result, Run } from './files.ts';
import {
  type AuditIssue,
  formatMetric,
  IMPACTS,
  type MeasuredRun,
  type Metric,
  type MetricKey,
  type PageAudit,
} from './metrics.ts';

export type CheckChange = {
  key: string;
  description: string;
  before: Result['status'] | null;
  after: Result['status'] | null;
  /** `reworded`: the check's text changed, so its two verdicts are not about the same thing. */
  change: 'fixed' | 'broke' | 'same' | 'changed' | 'new' | 'removed' | 'reworded';
  /** Over the earlier runs that judged this check as it is worded now, `after` excluded. */
  history: { passed: number; judged: number };
};

export type MetricChange = Omit<Metric, 'value'> & {
  before: number | null;
  after: number | null;
  /**
   * `usual`: it moved, but this run is within the usual range. `unclear`: too few
   * like runs to know the range, the runs did not cover the same ground, or the
   * base was not in the range itself, so what changed may have changed before it.
   */
  verdict: 'better' | 'worse' | 'same' | 'usual' | 'unclear' | 'none';
  /**
   * Where a run like this one is expected to land, going by `runs` earlier ones
   * other than the base, and what `verdict` was judged against. Null with fewer than MIN_RUNS_FOR_RANGE of them.
   */
  range: { min: number; max: number; runs: number } | null;
};

/** `varies`: only one of the two runs found it, but it comes and goes between earlier runs too. */
export type IssueChange = AuditIssue & { page: string; change: 'new' | 'resolved' | 'varies' };

export type Comparison = {
  base: { id: string; started_at: string | null };
  run: { id: string; started_at: string | null };
  /** What else differs between the runs (actor, address, model, screen), as sentences. */
  caveats: string[];
  checks: CheckChange[];
  metrics: MetricChange[];
  /** Every rule only one of the runs broke, on the pages measured in both. */
  issues: IssueChange[];
  /**
   * Counts, this run's check keys and our own words, with no page text and no
   * other value from a run file, e.g. "1 broke (pay). The runs also differ in actor."
   */
  headline: string;
};

export const MIN_RUNS_FOR_RANGE = 5;

/** The most recent runs used for each purpose: a check's history, and the usual range. */
const MAX_EARLIER = 10;

const startedAt = (run: Run): number => Date.parse(run.started_at ?? '');

/** Newest first: the finished runs of the same checklist that started before `run`. */
export function earlierRuns(run: Run, all: Run[]): Run[] {
  // A run with no start date compares as NaN, so it is never earlier than anything.
  return all
    .filter(
      (other) =>
        other.id !== run.id &&
        other.checklist === run.checklist &&
        other.status === 'completed' &&
        startedAt(other) < startedAt(run)
    )
    .sort((a, b) => startedAt(b) - startedAt(a));
}

/**
 * The runs worth measuring for a comparison, out of `earlier` (every earlier run,
 * newest first). Chosen for what each is used for, so that a project that takes
 * turns between setups still has enough runs like this one.
 */
export function runsToMeasure(base: Run, run: Run, earlier: Run[]): Run[] {
  const wanted = new Set([
    ...earlier.slice(0, MAX_EARLIER),
    ...earlier.filter((e) => e.id !== base.id && isLike(e, run)).slice(0, MAX_EARLIER),
    ...earlier.filter((e) => sameSettings(e, run)).slice(0, MAX_EARLIER),
  ]);
  return earlier.filter((e) => wanted.has(e) || e.id === base.id);
}

/** `earlier` is runsToMeasure's, newest first, with `base` among them when it is an earlier run. */
export function compareRuns(
  base: MeasuredRun,
  run: MeasuredRun,
  earlier: MeasuredRun[]
): Comparison {
  const others = earlier.filter((e) => e.run.id !== run.run.id);
  const checks = compareChecks(base.run, run.run, others.slice(0, MAX_EARLIER));
  const metrics = compareMetrics(base, run, others);
  const issues = compareIssues(base, run, others);
  const differences = differencesBetween(base.run, run.run);
  return {
    base: { id: base.run.id, started_at: base.run.started_at },
    run: { id: run.run.id, started_at: run.run.started_at },
    caveats: differences.map((d) => d.caveat),
    checks,
    metrics,
    issues,
    headline: headlineFor(checks, metrics, issues, differences, unseen(base, run)),
  };
}

// --- Checks ---

const checksOf = (run: Run): Map<string, Check> =>
  new Map(run.checklist_snapshot.checks.map((check) => [check.key, check]));

const statusesOf = (run: Run): Map<string, Result['status']> =>
  new Map(run.results.map((result) => [result.check, result.status]));

const sameWording = (a: Check, b: Check | undefined): boolean =>
  a.description === b?.description && a.type === b.type;

function compareChecks(base: Run, run: Run, earlier: MeasuredRun[]): CheckChange[] {
  const [was, is] = [checksOf(base), checksOf(run)];
  const [before, after] = [statusesOf(base), statusesOf(run)];
  const past = earlier.map((e) => ({ checks: checksOf(e.run), statuses: statusesOf(e.run) }));
  // In the run's own order, then the checks it no longer has.
  return [...new Map([...is, ...[...was].filter(([key]) => !is.has(key))]).values()].map(
    (check) => {
      const { key, description } = check;
      const verdicts = past
        .filter((p) => sameWording(check, p.checks.get(key)))
        .map((p) => p.statuses.get(key));
      const passed = verdicts.filter((v) => v === 'passed').length;
      const change = {
        key,
        description,
        before: (was.has(key) && before.get(key)) || null,
        after: (is.has(key) && after.get(key)) || null,
        history: { passed, judged: passed + verdicts.filter((v) => v === 'failed').length },
      };
      return { ...change, change: changeOf(was.get(key), is.get(key), change) };
    }
  );
}

function changeOf(
  was: Check | undefined,
  is: Check | undefined,
  { before, after }: Pick<CheckChange, 'before' | 'after'>
): CheckChange['change'] {
  if (!was) return 'new';
  if (!is) return 'removed';
  if (!sameWording(was, is)) return 'reworded';
  if (before === after) return 'same';
  if (before === 'failed' && after === 'passed') return 'fixed';
  return before === 'passed' && after === 'failed' ? 'broke' : 'changed';
}

// --- What the runs have in common ---

/** Where the run started, without the query: it can carry a token, and says little. */
function startOf(run: Run): { origin: string | null; start: string } {
  const url = URL.parse(run.url);
  return url
    ? { origin: url.origin, start: url.origin + url.pathname }
    : { origin: null, start: run.url };
}

/** What played the actor: the model when known, else the client that chose it. */
function playedBy(run: Run): string | null {
  const { model, client, kind } = run.runner;
  return model?.id ?? client?.name ?? (kind === 'cloud' ? 'the cloud' : null);
}

const providerOf = (run: Run): string | null => run.runner.model?.provider ?? null;

/** Screen settings with the defaults filled in, so leaving one out is not a difference. */
function screenOf(run: Run): string {
  const config = (run.checklist_snapshot.browser_config ?? {}) as {
    preset?: unknown;
    viewport?: { width?: unknown; height?: unknown } | null;
    touch?: unknown;
    locale?: unknown;
  };
  const { preset = 'desktop', viewport, touch, locale } = config;
  return JSON.stringify([
    preset,
    viewport?.width ?? null,
    viewport?.height ?? null,
    touch ?? preset !== 'desktop',
    locale ?? null,
  ]);
}

const browserOf = (run: Run): string =>
  run.runner.kind === 'cloud' ? 'cloud' : (run.runner.browser ?? 'local');

const samePlayer = (a: Run, b: Run): boolean =>
  playedBy(a) === playedBy(b) && providerOf(a) === providerOf(b);

/**
 * Something other than the product that differs. `caveat` may name values from
 * the run files; the headline, which a coding agent reads, uses `kind` (completing
 * "The runs also differ in") or `sentence`, which never do.
 */
type Difference = { caveat: string } & ({ kind: string } | { sentence: string });

function differencesBetween(base: Run, run: Run): Difference[] {
  const found: Difference[] = [];
  if (startedAt(base) > startedAt(run)) {
    found.push({
      sentence: 'The run compared with is newer.',
      caveat: 'The run compared with is newer than this one.',
    });
  }
  const unfinished = [
    ...(base.status === 'completed' ? [] : ['The run compared with']),
    ...(run.status === 'completed' ? [] : ['This run']),
  ];
  for (const which of unfinished) {
    found.push({
      sentence: `${which} did not finish.`,
      caveat: `${which} did not finish, so its numbers cover less of the journey.`,
    });
  }
  for (const [which, { resumed }] of [
    ['The run compared with', base],
    ['This run', run],
  ] as const) {
    if (!resumed) continue;
    found.push({
      sentence: `${which} was stopped and resumed.`,
      caveat: `${which} was stopped and resumed, so its steps and waiting cover more than one attempt.`,
    });
  }
  if (base.actor !== run.actor) {
    found.push({
      kind: 'actor',
      caveat: `A different actor: ${base.actor} before, ${run.actor} now.`,
    });
  }
  const [was, is] = [startOf(base), startOf(run)];
  if (was.start !== is.start) {
    found.push(
      was.origin && is.origin && was.origin !== is.origin
        ? {
            kind: 'address',
            caveat: `A different address: ${was.origin} before, ${is.origin} now.`,
          }
        : { kind: 'starting page', caveat: 'The runs started from different pages.' }
    );
  }
  if (!samePlayer(base, run)) {
    const [before, now] = [playedBy(base), playedBy(run)].map((name) => name ?? 'not recorded');
    found.push(
      before === now
        ? {
            kind: 'model provider',
            caveat: `The same model from a different provider: ${before}.`,
          }
        : {
            kind: 'model or client',
            caveat: `A different model or client played the actor: ${before} before, ${now} now.`,
          }
    );
  }
  if (browserOf(base) !== browserOf(run)) {
    found.push({
      kind: 'browser location',
      caveat: 'One run used a browser on another computer, so its page speeds are not alike.',
    });
  }
  if (screenOf(base) !== screenOf(run)) {
    found.push({
      kind: 'screen settings',
      caveat: 'The screen settings (size, touch or language) are different.',
    });
  }
  if (base.checklist_snapshot.instructions !== run.checklist_snapshot.instructions) {
    found.push({ kind: 'instructions', caveat: "The checklist's instructions have changed." });
  }
  if (base.knowledge !== run.knowledge) {
    found.push({
      kind: 'project knowledge',
      caveat: 'The project knowledge the actor could look up is different.',
    });
  }
  return found;
}

// --- Numbers ---

/** The same checks, worded the same. */
function sameChecks(a: Run, b: Run): boolean {
  const [ours, theirs] = [checksOf(a), checksOf(b)];
  return (
    ours.size === theirs.size &&
    [...ours].every(([key, check]) => sameWording(check, theirs.get(key)))
  );
}

const sameSettings = (a: Run, b: Run): boolean =>
  a.actor === b.actor &&
  startOf(a).start === startOf(b).start &&
  samePlayer(a, b) &&
  browserOf(a) === browserOf(b) &&
  screenOf(a) === screenOf(b) &&
  a.knowledge === b.knowledge &&
  a.checklist_snapshot.instructions === b.checklist_snapshot.instructions;

/**
 * Whether a run's numbers say what to expect of `run`: made the same way, in one
 * go, with the same verdict on every check. An actor that gave up at a failure
 * did less than one that got through, and says nothing about it.
 */
function isLike(other: Run, run: Run): boolean {
  if (other.status !== 'completed' || other.resumed) return false;
  if (!sameSettings(other, run) || !sameChecks(other, run)) return false;
  const [theirs, ours] = [statusesOf(other), statusesOf(run)];
  return [...checksOf(run).keys()].every((key) => theirs.get(key) === ours.get(key));
}

/** Timings never repeat exactly: closer than this is the same number. */
const NOISE: Record<Metric['unit'], number> = { count: 0, ms: 50, score: 0.005 };

const isSame = (metric: Pick<Metric, 'unit'>, a: number, b: number): boolean =>
  Math.abs(a - b) <= NOISE[metric.unit] || formatMetric(metric, a) === formatMetric(metric, b);

const within = (
  metric: Pick<Metric, 'unit'>,
  range: { min: number; max: number },
  value: number
): boolean =>
  (value >= range.min && value <= range.max) ||
  isSame(metric, value, range.min) ||
  isSame(metric, value, range.max);

/** Student's t at 98%, two-sided, from 4 degrees of freedom. The last serves for more. */
const T_98 = [3.747, 3.365, 3.143, 2.998, 2.896, 2.821, 2.764];

/** Added before taking logs, so a wait of nothing has one. */
const LOG_OFFSET_MS = 100;

/**
 * How far apart two runs must be, against half the usual range. More than 1, as
 * both of them vary. At 1, up to 14% of comparisons of an unchanged product read
 * better or worse after an earlier change; more costs real changes missed. See the
 * simulation in compare.test.ts.
 */
const EDGE_MARGIN = 1.2;

/** The scale a number's spread is even on. */
const toScale = (unit: Metric['unit'], value: number): number =>
  unit === 'ms' ? Math.log(value + LOG_OFFSET_MS) : value;

/**
 * Where the next run should land if nothing has changed: a 98% prediction
 * interval. The lowest and highest seen are not enough, as the next of n + 1 like
 * runs falls outside them 2 times in n + 1. The interval always holds every run it
 * was made from. It is 98% because several numbers are judged at once, and each
 * is a chance to be wrong. Times are taken as logs: they have a long tail
 * upwards. The floors stop runs that happened to agree from making a range so
 * thin that one more click is news.
 */
function usualRange(
  unit: Metric['unit'],
  past: number[]
): { min: number; max: number; runs: number } | null {
  const runs = past.length;
  if (runs < MIN_RUNS_FOR_RANGE) return null;
  const isTime = unit === 'ms';
  const values = past.map((v) => toScale(unit, v));
  const mean = values.reduce((sum, v) => sum + v, 0) / runs;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (runs - 1);
  const t = T_98[Math.min(runs - MIN_RUNS_FOR_RANGE, T_98.length - 1)]!;
  const reach = t * Math.sqrt(variance * (1 + 1 / runs));
  const back = (v: number) => (isTime ? Math.exp(v) - LOG_OFFSET_MS : v);
  const centre = back(mean);
  const floor = { count: Math.max(1, centre / 10), ms: Math.max(100, centre / 10), score: 0.02 };
  const low = Math.max(0, Math.min(back(mean - reach), centre - floor[unit]));
  const high = Math.max(back(mean + reach), centre + floor[unit]);
  // Counts are whole, so rounding inwards leaves out nothing. The others round
  // outwards to what formatMetric shows. toFixed drops floating point dust.
  const round = (v: number, how: (n: number) => number, step: number) =>
    how(Number((v * step).toFixed(6))) / step;
  if (unit === 'count') {
    return { min: round(low, Math.ceil, 1), max: round(high, Math.floor, 1), runs };
  }
  const step = isTime ? 1 / 100 : 100;
  return { min: round(low, Math.floor, step), max: round(high, Math.ceil, step), runs };
}

const valueOf = (run: MeasuredRun, key: MetricKey): number | null =>
  run.metrics.find((metric) => metric.key === key)?.value ?? null;

type PageKey = 'lcp_ms' | 'cls' | 'accessibility';
type JourneyKey = Exclude<MetricKey, PageKey>;

const isJourney = (key: MetricKey): key is JourneyKey =>
  key !== 'lcp_ms' && key !== 'cls' && key !== 'accessibility';

function compareMetrics(
  base: MeasuredRun,
  run: MeasuredRun,
  earlier: MeasuredRun[]
): MetricChange[] {
  const like = earlier.filter((e) => isLike(e.run, run.run));
  const baseIsLike = like.some((e) => e.run.id === base.run.id);
  // The base is on trial too, so it has no say in the range.
  const past = like.filter((e) => e.run.id !== base.run.id).slice(0, MAX_EARLIER);

  const verdictOf = (
    metric: Metric,
    before: number | null,
    range: MetricChange['range']
  ): MetricChange['verdict'] => {
    const after = metric.value;
    if (metric.better === null) return 'none';
    if (before === null || after === null || !canCompare(metric.key, base, run)) return 'unclear';
    // The worst of different pages can agree by accident, which says nothing.
    const alike = isJourney(metric.key) || samePagesMeasured(metric.key, base, run);
    if (isSame(metric, before, after)) return alike ? 'same' : 'unclear';
    if (!range || run.run.status !== 'completed') return 'unclear';
    if (within(metric, range, after)) return alike ? 'usual' : 'unclear';
    // A base out of the range had changed already, or was odd: this run is not news.
    if (!baseIsLike || !within(metric, range, before)) return 'unclear';
    // Nor is it when the two are close together, either side of the range's edge.
    // That happens when the product changed a little before the base.
    const [from, to, min, max] = [before, after, range.min, range.max].map((v) =>
      toScale(metric.unit, v)
    ) as [number, number, number, number];
    if (Math.abs(to - from) < (EDGE_MARGIN * (max - min)) / 2) return 'unclear';
    const verdict = after < before ? 'better' : 'worse';
    return couldMislead(metric.key, verdict, base, run) ? 'unclear' : verdict;
  };

  return run.metrics.map((metric) => {
    const { value, ...rest } = metric;
    const before = valueOf(base, metric.key);
    const values = past
      .filter((e) => canCompare(metric.key, e, run))
      .map((e) => valueOf(e, metric.key))
      .filter((v) => v !== null);
    const range = usualRange(metric.unit, values);
    return { ...rest, before, after: value, verdict: verdictOf(metric, before, range), range };
  });
}

/**
 * Whether two runs' values of a metric are of the same thing. A resumed run's
 * journey is more than one attempt. A page that was still loading when the actor
 * moved on was not measured, and if the other run did measure it, it may be the
 * worst page or the one with the problems.
 */
function canCompare(key: MetricKey, a: MeasuredRun, b: MeasuredRun): boolean {
  if (isJourney(key)) return !a.run.resumed && !b.run.resumed;
  const missed = (one: MeasuredRun, other: MeasuredRun) => {
    const measured = pagesMeasured(other, key);
    return (one.audits ?? []).some(
      (page) => page.settled === false && measured.has(pagePath(one.run, page.url))
    );
  };
  return !missed(a, b) && !missed(b, a);
}

/**
 * Whether a run got through its whole checklist: every scored check passed, or
 * did not apply because the one before it was meant to fail and did not.
 */
function gotThrough(run: Run): boolean {
  const statuses = statusesOf(run);
  return run.checklist_snapshot.checks.every((check) => {
    const status = statuses.get(check.key);
    return (
      check.type === 'informational' ||
      status === 'passed' ||
      (status === 'skipped' && check.run_condition === 'if_previous_failed')
    );
  });
}

/**
 * Whether two like runs covered different ground in the direction of the verdict.
 * One that failed the same check sooner took fewer steps, and one that missed the
 * slowest page has a faster worst page: neither is an improvement. The other way
 * round, getting further before failing costs steps and finds more to measure.
 */
function couldMislead(
  key: MetricKey,
  verdict: 'better' | 'worse',
  base: MeasuredRun,
  run: MeasuredRun
): boolean {
  if (isJourney(key)) {
    // Like runs have the same verdicts, so this one speaks for both.
    if (gotThrough(run.run)) return false;
    if (verdict === 'better') return true;
    const [was, is] = [valueOf(base, 'pages'), valueOf(run, 'pages')];
    return was === null || is === null || is > was;
  }
  const [was, is] = [pagesMeasured(base, key), pagesMeasured(run, key)];
  const [needed, covered] = verdict === 'better' ? [was, is] : [is, was];
  return [...needed].some((page) => !covered.has(page));
}

function samePagesMeasured(key: PageKey, a: MeasuredRun, b: MeasuredRun): boolean {
  const [one, other] = [pagesMeasured(a, key), pagesMeasured(b, key)];
  return one.size === other.size && [...one].every((page) => other.has(page));
}

// --- Accessibility problems ---

/** A page by its path, so localhost and staging line up. Another site keeps its address. */
function pagePath(run: Run, address: string): string {
  const url = URL.parse(address);
  if (!url) return address;
  return url.origin === startOf(run).origin ? url.pathname : url.origin + url.pathname;
}

const settledPages = ({ audits }: MeasuredRun): PageAudit[] =>
  (audits ?? []).filter((page) => page.settled !== false);

const pagesMeasured = (measured: MeasuredRun, key: PageKey): Set<string> =>
  new Set(
    settledPages(measured)
      .filter((page) => (key === 'accessibility' ? page.issues : page.load?.[key]) != null)
      .map((page) => pagePath(measured.run, page.url))
  );

function issuesByPage(measured: MeasuredRun): Map<string, Map<string, AuditIssue>> {
  const pages = new Map<string, Map<string, AuditIssue>>();
  for (const { url, issues } of settledPages(measured)) {
    if (!issues) continue;
    const page = pagePath(measured.run, url);
    const rules = pages.get(page) ?? new Map<string, AuditIssue>();
    for (const issue of issues) rules.set(issue.rule, issue);
    pages.set(page, rules);
  }
  return pages;
}

/** How many of the latest runs that checked a page say whether a problem was there. */
const RECENT = 3;

/**
 * Every rule that only one of the two runs broke, on the pages both checked. A
 * rule broken more or less often is not one. What a check finds depends on the
 * state the actor left the page in, so one run is weak evidence, and the latest
 * runs made the same way, the base among them, decide what to call it. `new`
 * when none of them had it: older runs are left out, so a problem that was fixed
 * and came back is new again. `resolved` when most of them had it. Otherwise it
 * `varies`. That includes a problem only the base had: one that was brought in
 * and fixed looks just like one that shows up now and then, and to call it
 * resolved would credit a fix that may never have been made.
 */
function compareIssues(base: MeasuredRun, run: MeasuredRun, earlier: MeasuredRun[]): IssueChange[] {
  const [before, after] = [issuesByPage(base), issuesByPage(run)];
  // How far a run got does not matter here, only that it checked the page.
  const past = earlier
    .filter((e) => e.run.status === 'completed' && sameSettings(e.run, run.run))
    .map(issuesByPage);
  const changeOfRule = (page: string, rule: string, found: 'new' | 'resolved') => {
    const recent = past.flatMap((pages) => pages.get(page) ?? []).slice(0, RECENT);
    const had = recent.filter((rules) => rules.has(rule)).length;
    const clear = found === 'new' ? had === 0 : !recent.length || had * 2 > recent.length;
    return clear ? found : 'varies';
  };
  const onlyIn = (
    here: typeof before,
    there: typeof before,
    found: 'new' | 'resolved'
  ): IssueChange[] =>
    [...here].flatMap(([page, rules]) => {
      const other = there.get(page);
      if (!other) return [];
      return [...rules.values()]
        .filter((issue) => !other.has(issue.rule))
        .map((issue) => ({ ...issue, page, change: changeOfRule(page, issue.rule, found) }));
    });
  const order = ['new', 'resolved', 'varies'];
  return [...onlyIn(after, before, 'new'), ...onlyIn(before, after, 'resolved')].sort(
    (a, b) =>
      order.indexOf(a.change) - order.indexOf(b.change) ||
      IMPACTS.indexOf(a.impact) - IMPACTS.indexOf(b.impact)
  );
}

// --- Headline ---

const MAX_KEYS = 5;
const MAX_KEY_LENGTH = 40;
const CHANGES = ['broke', 'fixed', 'changed', 'new', 'removed', 'reworded'] as const;

const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;

const clipKey = (key: string): string =>
  key.length > MAX_KEY_LENGTH ? `${key.slice(0, MAX_KEY_LENGTH - 3)}...` : key;

const listed = (items: string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

/** A check, and whether it was already going both ways before this run. */
function checkWords({ key, change, history: { passed, judged } }: CheckChange): string {
  const flaky = judged >= 3 && passed > 0 && passed < judged;
  return flaky && (change === 'broke' || change === 'fixed')
    ? `${clipKey(key)}, which passed ${passed} of ${judged} earlier runs`
    : clipKey(key);
}

function headlineFor(
  checks: CheckChange[],
  metrics: MetricChange[],
  issues: IssueChange[],
  differences: Difference[],
  notes: string[]
): string {
  const kinds = differences.flatMap((d) => ('kind' in d ? [d.kind] : []));
  return [
    whatChanged(checks, metrics, issues, kinds.length > 0, notes),
    ...(kinds.length ? [`The runs also differ in ${listed(kinds)}.`] : []),
    ...differences.flatMap((d) => ('sentence' in d ? [d.sentence] : [])),
  ].join(' ');
}

function whatChanged(
  checks: CheckChange[],
  metrics: MetricChange[],
  issues: IssueChange[],
  settingsDiffer: boolean,
  notes: string[]
): string {
  const parts: string[] = [];
  for (const change of CHANGES) {
    const those = checks.filter((c) => c.change === change);
    if (!those.length) continue;
    // "1 new" alone could be a new anything.
    const what =
      change === 'new' || change === 'removed'
        ? `${change} check${those.length === 1 ? '' : 's'}`
        : change;
    // A removed check's key is only in the other run's file, which may have come
    // with a cloned repository, so it is counted and not named.
    if (change === 'removed') {
      parts.push(`${those.length} ${what}`);
      continue;
    }
    const words = those.slice(0, MAX_KEYS).map(checkWords);
    const more = those.length > MAX_KEYS ? ` and ${those.length - MAX_KEYS} more` : '';
    const separator = words.some((w) => w.includes(',')) ? '; ' : ', ';
    parts.push(`${those.length} ${what} (${words.join(separator)}${more})`);
  }
  for (const verdict of ['worse', 'better'] as const) {
    const n = metrics.filter((m) => m.verdict === verdict).length;
    if (n) parts.push(`${plural(n, 'number')} ${verdict}`);
  }
  for (const change of ['new', 'resolved'] as const) {
    const n = settingsDiffer ? 0 : issues.filter((i) => i.change === change).length;
    if (n) parts.push(plural(n, `${change} accessibility problem`));
  }
  if (parts.length) return `${parts.join(', ')}.`;

  const judged = metrics.filter((m) => m.better !== null);
  const oneSided = judged.filter((m) => (m.before === null) !== (m.after === null)).length;
  const inBoth = metrics.filter((m) => m.before !== null && m.after !== null);
  const moved = inBoth.filter((m) => !isSame(m, m.before!, m.after!));
  const usual = moved.every(
    ({ range, ...m }) => range && within(m, range, m.before!) && within(m, range, m.after!)
  );
  // "Nothing changed" takes numbers that were recorded and can be compared.
  const known = judged.some((m) => m.before !== null && m.after !== null);
  const doubtful = inBoth.some((m) => m.verdict === 'unclear');
  if (known && !oneSided && usual && !doubtful && !issues.length && !notes.length) {
    // The range may span changes of the person's own, so it is named, not called no change.
    return moved.length
      ? 'No checks changed, and the numbers are within their usual range.'
      : 'Nothing changed.';
  }
  return [
    'No checks changed.',
    ...(usual
      ? []
      : [`${plural(moved.length, 'number')} moved, and it is unclear whether that matters.`]),
    ...(oneSided
      ? [
          `${plural(oneSided, 'number')} ${oneSided === 1 ? 'was' : 'were'} not recorded in both runs.`,
        ]
      : []),
    ...notes,
  ].join(' ');
}

/** What the numbers and the list of problems cannot show, for a headline with nothing else to say. */
function unseen(base: MeasuredRun, run: MeasuredRun): string[] {
  const keys = ['lcp_ms', 'cls', 'accessibility'] as const;
  const [before, after] = [issuesByPage(base), issuesByPage(run)];
  const recounted = [...after].some(([page, rules]) =>
    [...rules].some(([rule, { count }]) => (before.get(page)?.get(rule)?.count ?? count) !== count)
  );
  return [
    ...(base.audits && run.audits && !keys.every((key) => samePagesMeasured(key, base, run))
      ? ['The runs did not measure the same pages.']
      : []),
    ...(recounted ? ['An accessibility problem affects a different number of elements.'] : []),
  ];
}

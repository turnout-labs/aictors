// What a page of the product is like, measured in the page rather than judged by
// the model: how it loaded, how many fields it asks for, and the accessibility
// rules it breaks, by axe-core. The driver (driver.ts) runs this in an isolated
// world, so the page can neither see it nor stop it with a CSP.
//
// Only numbers, rule ids and axe-core's own words leave the page: runs are
// committed, and a page's text or markup can hold what somebody typed.

import type { CDPSession, Request, Response } from 'playwright-core';

import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import { AuditIssueSchema, type PageAudit } from './metrics.ts';

/** Once its content is in, a page gets this long to stop adding to itself. */
const PAUSE_LIMIT_MS = 1_000;
/** Kept back from the caller's time to read the page's address once more and answer. */
const ANSWER_MS = 250;
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

/**
 * axe-core as published, licence header included: read from its own package, not
 * bundled, since it is MPL-2.0. A read that failed is tried again next time.
 */
let axeSource: Promise<string> | undefined;
function loadAxe(): Promise<string> {
  axeSource ??= readFile(
    createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
    'utf8'
  ).catch((err: unknown) => {
    axeSource = undefined;
    throw err;
  });
  return axeSource;
}

/** Requests a page may draw itself from. Not its beacons (`ping`), sockets or `eventsource`s. */
const CONTENT_TYPES = new Set(['document', 'fetch', 'xhr', 'script', 'stylesheet', 'image']);
/** Requests that say by their address that they wait for news rather than fetch content. */
const POLLING = /[?&]transport=(long-?)?polling\b/i;
/** Hosts that only count visits and errors, and the usual addresses for doing it oneself. */
const TELEMETRY_HOST =
  /(^|\.)(google-analytics|googletagmanager|doubleclick|segment|mixpanel|amplitude|hotjar|clarity|fullstory|heapanalytics|posthog|plausible|sentry|bugsnag|datadoghq|browser-intake-[\w-]+|nr-data|cloudflareinsights|facebook|bat\.bing)\.(com|io|net|eu|ms)$/i;
const TELEMETRY_PATH =
  /\/(collect|beacon|track|tracking|telemetry|analytics|metrics|rum|vitals)\/?$/i;
/** A page with nothing open for this long has its first content: what comes after is its own business. */
const FIRST_LOAD_QUIET_MS = 2_000;
/** Open for longer than this, a request is not waited for again. */
const PATIENCE_MS = 10_000;

type OpenRequest = { address: string; began: number; image: boolean; late: boolean; ok: boolean };

/**
 * Whether one tab still waits for the content it loads with, told from its main
 * frame's requests. An open request counts unless it is of a kind that brings
 * no content (above), or
 * - this page has had an answer from the same address before (a poll), or
 * - it began after the page had been quiet for a while (a chat widget, a poll).
 * A first request that hangs, such as a long poll opened as the page loads,
 * looks just like a slow API, and counts: "still loading" is the safer mistake.
 */
export class ContentWatch {
  private readonly open = new Map<Request, OpenRequest>();
  private answered = new Set<string>();
  /** Asked again once answered: a poll, which a client-side route leaves running. */
  private readonly polled = new Set<string>();
  /** When the last request that counted closed. */
  private quietSince = performance.now();
  private loaded = false;

  began(request: Request): void {
    const type = request.resourceType();
    const url = URL.parse(request.url());
    if (!CONTENT_TYPES.has(type) || !url || POLLING.test(url.search)) return;
    if (TELEMETRY_HOST.test(url.hostname)) return;
    if (request.method() === 'POST' && TELEMETRY_PATH.test(url.pathname)) return;
    const now = performance.now();
    if (type === 'document') this.polled.clear();
    // Long digits are the time or a random number, there to get past a cache.
    const search = url.search.replace(/\d{10,}/g, '#');
    const address = `${request.method()} ${url.origin}${url.pathname}${search} ${request.postData() ?? ''}`;
    if (this.answered.has(address)) this.polled.add(address);
    if (!this.waiting() && now - this.quietSince >= FIRST_LOAD_QUIET_MS) this.loaded = true;
    const late = this.loaded && type !== 'document';
    this.open.set(request, { address, began: now, image: type === 'image', late, ok: true });
  }

  responded(response: Response): void {
    const entry = this.open.get(response.request());
    if (!entry) return;
    // A failed answer is often asked for again, with the page still waiting.
    entry.ok = response.status() < 400;
    if (/^text\/event-stream/i.test(response.headers()['content-type'] ?? ''))
      this.ended(response.request());
  }

  ended(request: Request, failed = false): void {
    const entry = this.open.get(request);
    if (!entry) return;
    const waited = this.waiting();
    this.open.delete(request);
    if (entry.ok && !failed) this.answered.add(entry.address);
    if (waited && !this.waiting()) this.quietSince = performance.now();
  }

  /** The main frame is at another address: a new document, or a client-side route. */
  navigated(): void {
    const now = performance.now();
    this.loaded = false;
    this.answered = new Set();
    this.quietSince = now;
    // A route's own requests can begin just before its address changes.
    for (const entry of this.open.values()) if (now - entry.began < 1_000) entry.late = false;
  }

  /** Whether content is on its way. Images count only when asked for. */
  waiting(images = false, patience = Number.POSITIVE_INFINITY): boolean {
    const now = performance.now();
    return [...this.open.values()].some(
      (r) =>
        !r.late &&
        (images || !r.image) &&
        now - r.began < patience &&
        !this.answered.has(r.address) &&
        !this.polled.has(r.address)
    );
  }

  /** Waits until nothing is on its way, or until `until`, or the signal. */
  async settle(until: number, images: boolean, signal?: AbortSignal): Promise<void> {
    // One request often leads to another, so a moment without any.
    let quiet = performance.now();
    for (let now = quiet; now < until && now - quiet < 100; now = performance.now()) {
      if (signal?.aborted) return;
      if (this.waiting(images, PATIENCE_MS)) quiet = now;
      await new Promise((ok) => setTimeout(ok, 25));
    }
  }
}

export type AuditOptions = {
  /** All the time there is, waiting included. What is measured by then is returned. */
  timeoutMs: number;
  /** How much of it may go on waiting for the page's content to come in. */
  contentMs: number;
  /** The most Chrome may be kept busy with the accessibility check. */
  checkMs: number;
  /** Ends the waiting, with nothing measured. A check that has begun is seen through. */
  signal?: AbortSignal;
  /**
   * Told what is known so far: first that the page is loading (`settled:
   * false`), then, as the accessibility check begins, everything but its issues
   * (`checking`), then, if images are still open, everything but the largest paint.
   */
  progress?: (audit: PageAudit, checking?: boolean) => void;
};

/**
 * Measures the page a DevTools session is on, main frame only, once its content
 * has come in. Null when it is not a web page, or moved on meanwhile, and
 * `error` when the server answered with an error, which is not the page. A page
 * still loading at the end of the wait is only said to be (`settled: false`).
 * An image still open does not make it so, since its fields and markup are all
 * there, but leaves out the largest paint, which that image may yet be.
 */
export async function auditPage(
  cdp: CDPSession,
  content: ContentWatch,
  { timeoutMs, contentMs, checkMs, signal, progress }: AuditOptions
): Promise<PageAudit | 'error' | null> {
  const deadline = performance.now() + timeoutMs - ANSWER_MS;
  const left = () => Math.max(0, Math.round(deadline - performance.now()));
  const contentDeadline = Math.min(deadline, performance.now() + contentMs);
  const stopped = new Promise<null>((ok) => {
    if (signal?.aborted) ok(null);
    signal?.addEventListener('abort', () => ok(null), { once: true });
  });

  const { frameTree } = await cdp.send('Page.getFrameTree');
  const { executionContextId } = await cdp.send('Page.createIsolatedWorld', {
    frameId: frameTree.frame.id,
    worldName: 'aictors-audit',
  });
  /** `stopAfterMs` has Chrome stop the script itself, as long as it has not awaited anything. */
  const run = async (expression: string, stopAfterMs?: number) => {
    const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
      expression,
      contextId: executionContextId,
      awaitPromise: true,
      returnByValue: true,
      ...(stopAfterMs ? { timeout: stopAfterMs } : {}),
    });
    if (exceptionDetails) throw new Error('The audit script failed in the page.');
    return result.value as unknown;
  };
  const measure = (limits: { parseMs: number; pauseMs: number }) =>
    Promise.race([
      run(`(${measureInPage.toString()})(${JSON.stringify(limits)})`) as ReturnType<
        typeof measureInPage
      >,
      stopped,
    ]);
  const entry = (page: { url: string; load: PageAudit['load'] }): PageAudit => ({
    url: page.url,
    at: new Date().toISOString(),
    load: page.load && { ttfb_ms: page.load.ttfb_ms, lcp_ms: null, cls: null },
    settled: false,
    fields: null,
    issues: null,
  });

  const first = await measure({ parseMs: 0, pauseMs: 0 });
  if (!first) return null;
  if (first.status >= 400) return 'error';
  progress?.(entry(first));

  let measured: Awaited<ReturnType<typeof measure>>;
  // What was drawn can ask for more: go round again while there is time.
  do {
    await content.settle(contentDeadline, false, signal);
    if (signal?.aborted) return null;
    measured = await measure({
      parseMs: Math.max(0, Math.round(contentDeadline - performance.now())),
      pauseMs: Math.min(PAUSE_LIMIT_MS, left()),
    });
  } while (measured && content.waiting(false, PATIENCE_MS) && performance.now() < contentDeadline);
  if (!measured || signal?.aborted) return null;
  // A client-side route may have swapped the page underneath. (A document load
  // took this world with it, so this throws.)
  const { url } = measured;
  const moved = async () => (await run('location.origin + location.pathname')) !== url;
  if (!measured.parsed || content.waiting()) return (await moved()) ? null : entry(measured);

  const { load, fields } = measured;
  const settled: PageAudit = {
    ...entry(measured),
    load: load && (content.waiting(true) ? { ...load, lcp_ms: null } : load),
    settled: true,
    fields,
  };
  progress?.(settled, true);
  settled.issues = await checkPage(run, checkMs, left).catch(() => null);
  if (await moved()) return null;
  if (!load || settled.load?.lcp_ms !== null || !content.waiting(true)) return settled;
  // The images last, since all else is known: only the largest paint waits for them.
  progress?.({ ...settled });
  await content.settle(contentDeadline, true, signal);
  if (signal?.aborted || content.waiting(true)) return settled;
  const painted = await measure({ parseMs: 0, pauseMs: 0 });
  return painted?.url === url ? { ...settled, load: painted.load } : settled;
}

/** The accessibility check, in what time is left. Null without the time, or on a page too big for it. */
async function checkPage(
  run: (expression: string, stopAfterMs?: number) => Promise<unknown>,
  checkMs: number,
  left: () => number
): Promise<PageAudit['issues']> {
  const axe = await loadAxe();
  if (left() < 500) return null;
  await run(`${axe}\n;0`);
  const budget = Math.min(checkMs, left() - ANSWER_MS);
  if (budget <= 0) return null;
  // Chrome does not answer an evaluation it stopped while a promise was pending.
  let timer: NodeJS.Timeout | undefined;
  const found = await Promise.race([
    run(`(${checkInPage.toString()})(${JSON.stringify(WCAG_TAGS)})`, budget),
    new Promise((ok) => (timer = setTimeout(ok, budget + ANSWER_MS))),
  ]).finally(() => clearTimeout(timer));
  return AuditIssueSchema.array().parse(found);
}

/** The little of axe-core's API used here. */
type Axe = {
  run(
    context: Document,
    options: Record<string, unknown>
  ): Promise<{
    violations: Array<{ id: string; impact?: string | null; help: string; nodes: unknown[] }>;
  }>;
};

/**
 * Runs in the page, serialised with `toString()`, so it closes over nothing but
 * its argument. Reads only.
 * A form's own properties can be hidden by its fields' names, and the document's
 * by its images' and forms', so neither is read directly.
 * ponytail: frames are not searched, so a card form in a payment provider's
 * frame adds no fields.
 */
async function measureInPage(limits: { parseMs: number; pauseMs: number }) {
  const address = () => location.origin + location.pathname;
  const url = address();
  if (!/^https?:$/.test(location.protocol)) return null;

  const readyState = Object.getOwnPropertyDescriptor(Document.prototype, 'readyState')!.get!;
  const parsed = () => readyState.call(document) !== 'loading';
  // A document sent in pieces is not all there yet.
  if (!parsed()) {
    await new Promise((ok) => {
      addEventListener('DOMContentLoaded', ok, { once: true });
      setTimeout(ok, limits.parseMs);
    });
  }
  // Content arriving right now: wait for a pause in it.
  await new Promise<void>((ok) => {
    const settled = () => {
      observer.disconnect();
      clearTimeout(limit);
      ok();
    };
    const limit = setTimeout(settled, limits.pauseMs);
    let pause = setTimeout(settled, Math.min(100, limits.pauseMs));
    const observer = new MutationObserver(() => {
      clearTimeout(pause);
      pause = setTimeout(settled, 200);
    });
    observer.observe(document, { childList: true, subtree: true });
  });

  type Shift = PerformanceEntry & { value: number; hadRecentInput: boolean };
  /** Paints and layout shifts so far, from one observer, since both kinds come at once. */
  const recorded = () =>
    new Promise<PerformanceEntry[]>((ok) => {
      const observer = new PerformanceObserver((list) => done(list.getEntries()));
      const done = (entries: PerformanceEntry[]) => {
        observer.disconnect();
        ok(entries);
      };
      for (const type of ['largest-contentful-paint', 'layout-shift']) {
        observer.observe({ type, buffered: true });
      }
      // Nothing recorded means no callback at all.
      setTimeout(() => done(observer.takeRecords()), 100);
    });
  const [navigation] = performance.getEntriesByType('navigation') as Array<
    PerformanceNavigationTiming & { activationStart?: number }
  >;
  const loadedAt = navigation && new URL(navigation.name);
  let load: { ttfb_ms: number | null; lcp_ms: number | null; cls: number | null } | null = null;
  let status = 0;
  // A client-side route has the timings of the page the document loaded at.
  if (navigation && loadedAt && loadedAt.origin + loadedAt.pathname === url) {
    status = navigation.responseStatus ?? 0;
    const entries = await recorded();
    const shifts = entries.filter((e) => e.entryType === 'layout-shift') as Shift[];
    // A prerendered page is timed from when it was shown.
    const since = (ms: number) => Math.max(0, Math.round(ms - (navigation.activationStart ?? 0)));
    // CLS is the worst burst of shifts: gaps under 1 s, 5 s at most.
    let worst = 0;
    let burst = 0;
    let first = 0;
    let last = 0;
    for (const shift of shifts) {
      if (shift.hadRecentInput) continue;
      const joined = burst > 0 && shift.startTime - last < 1000 && shift.startTime - first < 5000;
      if (!joined) first = shift.startTime;
      burst = joined ? burst + shift.value : shift.value;
      last = shift.startTime;
      worst = Math.max(worst, burst);
    }
    const paint = entries.filter((e) => e.entryType === 'largest-contentful-paint').at(-1);
    load = {
      ttfb_ms: navigation.responseStart > 0 ? since(navigation.responseStart) : null,
      lcp_ms: paint ? since(paint.startTime) : null,
      cls: PerformanceObserver.supportedEntryTypes.includes('layout-shift')
        ? Math.round(worst * 10_000) / 10_000
        : null,
    };
  }

  const shown = (el: Element) => {
    const rect = el.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      // Parked off the page, as a trap for bots is.
      rect.right + scrollX > 0 &&
      rect.bottom + scrollY > 0 &&
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
    );
  };
  type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  const controls: Field[] = [];
  const collect = (root: Document | ShadowRoot) => {
    const { querySelectorAll } =
      root instanceof ShadowRoot ? DocumentFragment.prototype : Document.prototype;
    for (const el of Array.from(querySelectorAll.call(root, '*'))) {
      if (/^(input|select|textarea)$/.test(el.localName)) controls.push(el as Field);
      if (el.shadowRoot instanceof ShadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);
  // Radios with one name are one question, asked once per form.
  const radios = new Map<HTMLFormElement | null, Set<string>>();
  const requiredRadios = new Map<HTMLFormElement | null, Set<string>>();
  const fields = { total: 0, required: 0 };
  const firstOf = (seen: typeof radios, el: Field) => {
    if (el.type !== 'radio' || !el.name) return true;
    const names = seen.get(el.form) ?? new Set<string>();
    seen.set(el.form, names);
    return names.size !== names.add(el.name).size;
  };
  for (const el of controls) {
    if (['hidden', 'submit', 'button', 'reset', 'image'].includes(el.type)) continue;
    // A styled checkbox, radio or upload hides the real one behind its label.
    const styled = ['checkbox', 'radio', 'file'].includes(el.type);
    if (!shown(el) && !(styled && Array.from(el.labels ?? []).some(shown))) continue;
    if (firstOf(radios, el)) fields.total += 1;
    const required = el.required || el.getAttribute('aria-required') === 'true';
    if (required && firstOf(requiredRadios, el)) fields.required += 1;
  }

  return { url, load, fields, status, parsed: parsed() };
}

/**
 * Runs in the page once axe-core is in its world, serialised as above. Starts
 * axe-core before any `await`, so the evaluation's own timeout can stop it, and
 * asks it for no requests of its own (`preload`).
 */
async function checkInPage(tags: string[]) {
  const { axe } = globalThis as unknown as { axe: Axe };
  const { violations } = await axe.run(document, {
    runOnly: { type: 'tag', values: tags },
    iframes: false,
    preload: false,
    resultTypes: ['violations'],
    selectors: false,
    restoreScroll: true,
  });
  return violations.map((v) => ({
    rule: v.id,
    impact: v.impact ?? 'minor',
    help: v.help,
    count: v.nodes.length,
  }));
}

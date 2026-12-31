// What the page measuring tests share: a project, a run's audits.json, and a
// browser with no page behind it.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TestContext } from 'node:test';

import type { AuditOptions } from '../../src/audit.ts';
import type { LocalDriver } from '../../src/driver.ts';
import { type Audits, AuditsSchema, type PageAudit } from '../../src/metrics.ts';
import { LocalSession } from '../../src/run.ts';
import { makeProject } from './project.ts';

export async function auditProject(base: string, start = '/'): Promise<string> {
  return makeProject({
    '.aictors/aictors.json': JSON.stringify({
      format: 'aictors/1',
      local_base_url: base,
      headless: true,
    }),
    '.aictors/actors/shopper.json': JSON.stringify({ name: 'Shopper', description: 'New here' }),
    '.aictors/checklists/shop.json': JSON.stringify({
      name: 'Shop',
      actor: 'shopper',
      url: `https://shop.example.com${start}?token=PAGE-TEXT`,
      instructions: 'Look around.',
      checks: [{ key: 'heading', description: 'The shop is named' }],
    }),
    '.aictors/interviews/visit.json': JSON.stringify({
      name: 'Visit',
      actor: 'shopper',
      url: 'https://shop.example.com/',
      sections: [{ title: 'Start', items: [{ prompt: 'How was it?' }] }],
    }),
  });
}

/** The id of the run a reply announces. */
export const runId = (text: string) => text.match(/Run (\S+) (?:started|resumed)/)![1]!;

export const auditsText = (dir: string, id: string) =>
  readFile(join(dir, '.aictors', 'runs', id, 'audits.json'), 'utf8').catch(() => null);

export async function audits(dir: string, id: string): Promise<Audits> {
  return AuditsSchema.parse(JSON.parse((await auditsText(dir, id))!));
}

/** Starts a run in real Chrome, or skips the test where there is none. */
export async function startInChrome(t: TestContext, dir: string) {
  const session = new LocalSession({ project: dir });
  t.after(() => session.close());
  try {
    return { session, id: runId(await session.startRun({ checklist: 'shop' })) };
  } catch (err) {
    if (!/Could not start Chrome/.test((err as Error).message)) throw err;
    t.skip('No Chrome on this machine');
    return null;
  }
}

export async function clickButton(session: LocalSession, label: string) {
  const { text } = await session.browserTool('read_page', { filter: 'all' });
  const ref = text.match(new RegExp(`button "${label}"[^\\n]*?\\b(ref_\\d+)`))?.[1];
  assert.ok(ref, `${label} in ${text}`);
  await session.browserTool('click', { ref });
}

/** A browser with no page behind it: `audit` stands in for the measuring. */
export function fakeBrowser(
  audit?: (url: string, options: AuditOptions) => Promise<PageAudit | 'error' | null>
) {
  let current = 'about:blank';
  const tried: string[] = [];
  const page = {
    id: 'page-1',
    goto: async (url: string) => {
      current = url;
    },
    url: () => current,
    title: async () => 'Shop',
    evaluate: async () => ({ ok: true, text: 'Shop', truncated: false }),
    waitForTimeout: async () => {},
    waitForLoadState: async () => {},
  };
  const driver = {
    context: { activePage: async () => page, pages: async () => [page] },
    takeRefusal: () => null,
    close: async () => {},
    ...(audit
      ? {
          audit: (options: AuditOptions) => {
            tried.push(current);
            return audit(current, options);
          },
        }
      : {}),
  } as unknown as LocalDriver;
  /** The page goes somewhere by itself. */
  const moveTo = (url: string) => {
    current = url;
  };
  return { launch: async () => driver, tried, moveTo };
}

export const audited = (url: string): PageAudit => ({
  url: url.split('?')[0]!,
  at: '2026-12-01T00:00:00.000Z',
  load: null,
  settled: true,
  fields: { total: 0, required: 0 },
  issues: [],
});

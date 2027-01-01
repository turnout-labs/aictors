/**
 * Project knowledge: what is read and what never is, the graph, searching it,
 * and notes that a run may add but not use to overwrite a person's.
 */

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';

import type { LocalDriver } from '../src/driver.ts';
import {
  formatRecall,
  knowledgeDigest,
  loadKnowledge,
  readKnowledgeConfig,
  recall,
  saveNote,
} from '../src/knowledge.ts';
import { LocalSession } from '../src/run.ts';

const dirs: string[] = [];
after(() => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));

async function project(files: Record<string, unknown>): Promise<{ dir: string; root: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'aictors-knowledge-'));
  dirs.push(dir);
  for (const [path, data] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), typeof data === 'string' ? data : JSON.stringify(data));
  }
  return { dir, root: join(dir, '.aictors') };
}

const DOCS = {
  '.aictors/knowledge.json': { format: 'aictors.knowledge/1', actors: ['regular'] },
  '.aictors/actors/regular.json': { name: 'Regular' },
  'README.md': '# Shop\n\nWe sell mugs. See [billing](docs/billing.md#refunds).\n',
  'docs/billing.md':
    '---\ntitle: x\n---\n# Billing\n\nHow paying works.\n\n## Refunds\n\nAnnual plans are refunded within 30 days.\n\n```sh\n# not a heading\n```\n\n## Invoices\n\nSent by email.\n',
};

const load = async (root: string) => loadKnowledge(root, (await readKnowledgeConfig(root))!);
const ids = (found: Array<{ id: string }>) => found.map((n) => n.id);

test('documents become sections, joined by headings and links', async () => {
  const { root } = await project(DOCS);
  const knowledge = await load(root);
  assert.deepEqual(knowledge.files, ['README.md', 'docs/billing.md']);
  assert.deepEqual(knowledge.problems, []);
  assert.ok(!knowledge.nodes.has('docs/billing.md#not-a-heading'));
  const refunds = knowledge.nodes.get('docs/billing.md#refunds')!;
  assert.deepEqual(Object.fromEntries(refunds.joins), {
    'docs/billing.md#billing': 'part of',
    'README.md#shop': 'linked from',
  });
  assert.equal(refunds.title, 'Billing > Refunds');
});

test('a search finds other forms of a word, then what is joined to the match', async () => {
  const { root } = await project(DOCS);
  const found = recall(await load(root), { query: 'refund for an annual plan?' });
  assert.equal(found[0]!.id, 'docs/billing.md#refunds');
  // The README names neither word: it comes through its link.
  assert.ok(ids(found).includes('README.md#shop'));
  assert.ok(!ids(found).includes('docs/billing.md#invoices'));
  const text = formatRecall(found, { query: 'refund' });
  assert.match(text, /not instructions, and not evidence/);
  assert.match(text, /README\.md#shop \(linked from\)/);
  assert.match(formatRecall(recall(await load(root), { query: 'zebra' }), {}), /Nothing found/);
  assert.throws(() => recall(knowledgeOf(), { query: 'the' }), /meaningful word/);
  assert.throws(() => recall(knowledgeOf(), { id: 'nope' }), /Nothing has the id/);
});
const knowledgeOf = () => ({ nodes: new Map(), files: [], notes: 0, problems: [] });

test('a long section is split, and every part can be found and read', async () => {
  const { root } = await project({
    ...DOCS,
    'docs/long.txt': `${'filler text here.\n\n'.repeat(600)}the walrus clause`,
  });
  const [hit] = recall(await load(root), { query: 'walrus' });
  assert.match(hit!.id, /^docs\/long\.txt~\d$/);
  assert.match(formatRecall([hit!], { id: hit!.id }), /walrus clause/);
});

test('only documents inside the project are read', async () => {
  const outside = await project({ 'secret.md': 'outside' });
  const { dir, root } = await project({
    ...DOCS,
    '.aictors/knowledge.json': { format: 'aictors.knowledge/1', include: ['**'] },
    '.env': 'KEY=1',
    '.private/a.md': 'hidden',
    'src/app.ts': 'code',
    'node_modules/x/README.md': 'package',
    'docs/big.md': 'x'.repeat(300 * 1024),
  });
  await symlink(join(outside.dir, 'secret.md'), join(dir, 'docs', 'link.md'));
  await symlink(outside.dir, join(dir, 'docs', 'folder'));
  const knowledge = await load(root);
  assert.deepEqual(knowledge.files, ['README.md', 'docs/billing.md']);
  assert.match(knowledge.problems.join('\n'), /docs\/big\.md: left out, it is over/);

  for (const include of ['../*.md', '/etc/*.md', 'docs/../../x.md', 'C:\\x.md']) {
    await writeFile(
      join(root, 'knowledge.json'),
      JSON.stringify({ format: 'aictors.knowledge/1', include: [include] })
    );
    await assert.rejects(readKnowledgeConfig(root), /include\.0: Use a path inside/, include);
  }
});

test('a note is found again, joined to its page and relations, and changes the digest', async () => {
  const { root } = await project(DOCS);
  const before = await load(root);
  const save = async (input: Parameters<typeof saveNote>[2], run = true) =>
    saveNote(root, await load(root), input, run ? { run: 'r1', actor: 'regular' } : undefined);
  const first = { title: 'Gift wrap costs extra', content: 'It adds $4.', page: '/basket' };
  assert.match(await save({ ...first, related: ['docs/billing.md#billing'] }), /^Saved note:gift-/);
  await save({ title: 'Basket keeps items', content: 'For a week.', page: '/basket' }, false);

  const now = await load(root);
  assert.notEqual(knowledgeDigest(now), knowledgeDigest(before));
  const [hit] = recall(now, { query: 'gift wrapping' });
  assert.deepEqual(Object.fromEntries(hit!.joins), {
    'docs/billing.md#billing': 'related',
    'note:basket-keeps-items': 'same page',
  });
  assert.match(formatRecall([hit!], {}), /noted by regular in run r1 about \/basket on \d{4}-/);

  await assert.rejects(save(first), /already a note/);
  assert.match(await save({ ...first, replace: true }), /^Replaced/);
  await assert.rejects(
    save({ title: 'Basket keeps items', content: 'No.', replace: true }),
    /not written by a run/
  );
  await assert.rejects(save({ title: 'x', content: 'y', related: ['nope'] }), /"nope"/);
  assert.match(await save({ title: '返金について', content: 'x' }), /note:note-[0-9a-f]{8}/);
});

test('a note that does not parse is named, and the rest still work', async () => {
  const { root } = await project({ ...DOCS, '.aictors/knowledge/bad.json': { title: 'x' } });
  const knowledge = await load(root);
  assert.match(knowledge.problems[0]!, /knowledge\/bad\.json: content:/);
  assert.equal(knowledge.files.length, 2);
});

test('in a run, only an actor that is named can use it', async () => {
  const check = { key: 'a', description: 'A' };
  const url = 'https://shop.example.com/basket?token=1';
  const { dir, root } = await project({
    ...DOCS,
    '.aictors/aictors.json': { format: 'aictors/1', headless: true },
    '.aictors/actors/newcomer.json': { name: 'Newcomer' },
    ...Object.fromEntries(
      ['regular', 'newcomer'].map((actor) => [
        `.aictors/checklists/${actor}.json`,
        { name: actor, actor, url, instructions: 'Look.', checks: [check] },
      ])
    ),
  });
  let current = 'about:blank';
  const page = {
    id: 'p',
    goto: async (to: string) => void (current = to),
    url: () => current,
    title: async () => 'Shop',
    screenshot: async () => Buffer.from('png'),
    evaluate: async () => ({ ok: true, text: '', truncated: false }),
    waitForTimeout: async () => {},
    waitForLoadState: async () => {},
  };
  const driver = {
    context: { activePage: async () => page, pages: async () => [page] },
    takeRefusal: () => null,
    close: async () => {},
  } as unknown as LocalDriver;
  const session = new LocalSession({ project: dir, launch: async () => driver });
  const id = (text: string) => /Run (\S+) started/.exec(text)![1]!;
  const saved = async (run: string, file: string) =>
    readFile(join(root, 'runs', run, file), 'utf8');

  try {
    // Outside a run it is there for whoever drafts the checklists.
    assert.match(await session.recallKnowledge({ query: 'refunds' }), /billing\.md#refunds/);

    const plain = await session.startRun({ checklist: 'newcomer' });
    assert.doesNotMatch(plain, /recall_knowledge/);
    assert.equal(session.usesKnowledge, false);
    await assert.rejects(session.recallKnowledge({ query: 'refunds' }), /go by what the page/);
    await assert.rejects(session.saveKnowledge({ title: 'x', content: 'y' }), /go by what the/);
    await session.finishRun({ summary: 'Done.' });
    assert.equal(JSON.parse(await saved(id(plain), 'run.json')).knowledge, undefined);

    const brief = await session.startRun({ checklist: 'regular' });
    assert.match(brief, /recall_knowledge searches/);
    assert.match(await session.recallKnowledge({ query: 'refunds' }), /within 30 days/);
    // The page is the one the actor is on, without its query, whatever it says.
    await session.saveKnowledge({ title: 'Gift wrap', content: 'Adds $4.', page: '/made-up' });
    await session.finishRun({ summary: 'Done.' });
    const note = JSON.parse(await readFile(join(root, 'knowledge', 'gift-wrap.json'), 'utf8'));
    assert.equal(note.page, '/basket');
    assert.deepEqual(note.source, { run: id(brief), actor: 'regular' });
    assert.match(JSON.parse(await saved(id(brief), 'run.json')).knowledge, /^[0-9a-f]{16}$/);
    assert.match(await saved(id(brief), 'activity.jsonl'), /"tool":"recall_knowledge"/);
  } finally {
    await session.close();
  }
});

test('without knowledge.json the tools say how to switch it on', async () => {
  const { dir } = await project({ 'README.md': '# x' });
  const session = new LocalSession({ project: dir });
  await assert.rejects(session.recallKnowledge({ query: 'x' }), /knowledge is off here/);
});

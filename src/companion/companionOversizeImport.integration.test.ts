// @vitest-environment node
import { File } from 'node:buffer';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { bodyPartNodeId } from '../../lib/core/database/bodyPartitionIdentity';
import { TEXT_BODY_MAX_BYTES, utf8ByteLength } from '../../lib/core/nodes/textBodyBudget';
import { readCurrentParentOrderWithDbPort } from '../../lib/core/sync/currentParentOrderStore';
import { companionEpubBook } from '../../tests/fixtures/companionEpubBook';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { loadCompanionWorkspaceNode } from '../shared/platform/companion/runtime/companionWorkspaceNodeStore';
import { getIosCompanionDatabaseOwner } from '../shared/platform/companion/runtime/iosCompanionDatabaseBootstrap';
import { loadCompanionWorkspaceSyncState } from '../shared/platform/companionWorkspaceSync';

import { createCompanionFileImportHandler } from './companionFileImportActions';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

let library: Awaited<ReturnType<typeof createSearchLibrary>>;
beforeEach(async () => { library = await createSearchLibrary(0); });
afterEach(async () => { await library.close(); });

async function importFile(body: string | Uint8Array, name: string) {
  const workspace = { refreshAfterMutation: async () => (await loadCompanionWorkspaceSyncState()).workspace_snapshot };
  const source = new File([typeof body === 'string' ? body : Uint8Array.from(body)], name);
  const result = await createCompanionFileImportHandler(workspace)(source);
  if (!('nodeId' in result)) throw new Error(`Import failed: ${JSON.stringify(result)}`);
  return result;
}
async function children(id: string) {
  const order = await getIosCompanionDatabaseOwner().read(db => readCurrentParentOrderWithDbPort(db, id));
  return Promise.all(order.map(child => loadCompanionWorkspaceNode(child)));
}
const paragraph = (n: number) => `Paragraph ${n} ${'word '.repeat(400)}\n\n`;
const bigBody = (count: number) => Array.from({ length: count }, (_, i) => paragraph(i)).join('');

it.each(['source.md', 'source.txt'])('splits a %s body over 1 MiB into an empty parent and numbered sub-topics', async (name) => {
  const body = bigBody(700);
  expect(utf8ByteLength(body)).toBeGreaterThan(TEXT_BODY_MAX_BYTES);
  const result = await importFile(name.endsWith('.md') ? `---\ntitle: Large file\n---\n${body}` : body, name);
  const root = (await loadCompanionWorkspaceNode(result.nodeId))!;
  expect(root.content).toBe('');
  const parts = await children(root.id);
  expect(parts.length).toBe(2);
  parts.forEach((part, index) => {
    expect(part!.id).toBe(bodyPartNodeId(root.id, index));
    expect(part!.title).toBe(`${root.title} (${index + 1})`);
    expect(part!.parentNodeId).toBe(root.id);
    expect(utf8ByteLength(part!.content)).toBeLessThanOrEqual(TEXT_BODY_MAX_BYTES);
  });
  const joined = parts.map(part => part!.content).join('');
  expect(joined.length).toBeGreaterThan(body.length - 200);
  expect(joined).toContain('Paragraph 699 ');
});

it('splits an oversized EPUB chapter into numbered sub-topics and leaves other chapters alone', async () => {
  const big = '<p>' + 'word '.repeat(100000) + '</p>' + ('<p>' + 'word '.repeat(2000) + '</p>').repeat(80);
  const result = await importFile(companionEpubBook(false, false, big), 'Book.epub');
  const root = (await loadCompanionWorkspaceNode(result.nodeId))!;
  const group = (await children(root.id))[0]!;
  const chapter = (await children(group.id))[0]!;
  expect(chapter.content).toBe('');
  const kids = await children(chapter.id);
  expect(kids[0]!.id).toBe(bodyPartNodeId(chapter.id, 0));
  expect(kids[0]!.title).toBe(`${chapter.title} (1)`);
  expect(kids.length).toBe(2);
  const whole = library.database.prepare("SELECT COUNT(*) AS n FROM nodes WHERE kind='topic' AND deleted_at IS NULL AND LENGTH(content) > ?").get(TEXT_BODY_MAX_BYTES) as { n: number };
  expect(whole.n).toBe(0);
});

it('keeps the opening text of the whole chapter on the emptied parent and the sub-topics out of the import record', async () => {
  const big = '<p>' + 'word '.repeat(100000) + '</p>' + ('<p>' + 'word '.repeat(2000) + '</p>').repeat(80);
  const result = await importFile(companionEpubBook(false, false, big), 'Book.epub');
  const root = (await loadCompanionWorkspaceNode(result.nodeId))!;
  const chapter = (await children((await children(root.id))[0]!.id))[0]!;
  const rows = library.database.prepare('SELECT id, opening_text, hide_title_heading AS hide, import_source_fingerprint AS fingerprint FROM nodes WHERE id = ? OR parent_id = ?')
    .all(chapter.id, chapter.id) as { id: string; opening_text: string | null; hide: number; fingerprint: string | null }[];
  expect(rows.find(row => row.id === chapter.id)!.opening_text).toContain('First chapter body');
  for (const part of rows.filter(row => row.id !== chapter.id)) expect(part).toMatchObject({ hide: 0, fingerprint: null });
});

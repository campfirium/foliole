// @vitest-environment node
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { softDeleteNodes, restoreNodes } from '../../lib/core/database/nodeMutations.js';
import { loadWorkspaceListProjection } from '../../lib/core/database/workspaceListProjection.js';
import { loadWorkspaceListSnapshot, queryWorkspaceRows } from '../../lib/core/database/workspaceListSnapshot.js';
import { findLeadingFrontmatter } from '../../lib/core/markdown/leadingFrontmatter.js';
import { readNodeAuthorText } from '../../lib/core/nodes/nodeAuthorFrontmatter.js';
import { readTopicCollections } from '../../lib/core/nodes/topicCollectionsFrontmatter.js';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import { closeLibraries, createPeer, edit, startLibraries } from './syncLibrary.testSupport.js';

beforeEach(startLibraries);
afterEach(closeLibraries);
const header = '---\nauthor: [[Ada Lovelace]]\ncollections:\n  - "Guide"\n---';
const cases = [
  '', 'No header', 'Body\n---\nauthor: Ada\n---', '---', '---\nauthor: Ada',
  `${header}\nBody`, `${header.replaceAll('\n', '\r\n')}\r\nBody`, `\ufeff${header}\nBody`,
  ' \t--- \nauthor: Ada\n --- \nBody', header,
  '---\nauthor: Ada\n --- \ncollections:\n  - Guide\n---\nBody',
  '---\nauthor: Ada\ncollections: [Guide]\n---\nBody',
  `---\nnote: ${'x'.repeat(20_000)}\nauthor: Ada\ncollections:\n  - Guide\n---\nBody`,
  `${'First paragraph '.repeat(20_000)}\n---\nauthor: Ada\n---`,
  `---\nauthor: Ada\n---\n${'Body\n'.repeat(20_000)}`,
  'First --- paragraph\nauthor: Ada\n---'
];
/** Leading YAML is stored in its own field; the body keeps only what follows it. */
function split(content: string) {
  const block = findLeadingFrontmatter(content);
  return block
    ? { body: content.slice(block.bodyStart), frontmatter: content.slice(0, block.bodyStart) }
    : { body: content, frontmatter: null };
}
function summaries(content: string) {
  const frontmatter = split(content).frontmatter ?? '';
  let collections: string[] = [];
  try { collections = readTopicCollections(frontmatter); } catch { /* List behavior for malformed collections. */ }
  return { authorText: readNodeAuthorText(frontmatter), collections };
}
function setFrontmatter(peer: ReturnType<typeof createPeer>, id: string, frontmatter: string | null) {
  peer.db.prepare('UPDATE nodes SET frontmatter = ? WHERE id = ?').run(frontmatter, id);
}

it('keeps complete and targeted list metadata equivalent to the original bodies across delimiter formats', () => {
  const peer = createPeer('metadata');
  const insert = peer.db.prepare(`INSERT INTO nodes (id, kind, title, content, frontmatter, opening_text, created_at, updated_at)
    VALUES (?, 'topic', ?, ?, ?, 'Opening stays available', 'now', 'now')`);
  cases.forEach((content, index) => {
    const { body, frontmatter } = split(content);
    insert.run(`node-${index}`, `Topic ${index}`, body, frontmatter);
  });
  const rows = queryWorkspaceRows(peer.driver);
  const full = loadWorkspaceListSnapshot(peer.driver, { includePdfOpenings: false })!;
  cases.forEach((content, index) => {
    const id = `node-${index}`;
    const scoped = loadWorkspaceListProjection(peer.driver, { nodeIds: [id], structure: false });
    expect(full.nodesById[id]).toMatchObject({ ...summaries(content), content: '', hasContent: split(content).body.trim().length > 0 });
    expect(scoped.nodesById[id]).toMatchObject(summaries(content));
    expect(scoped.directOpeningById[id]).toBe('Opening stays available');
    expect(rows.find(row => row.id === id)!.collection_source_content).toBe(split(content).frontmatter);
  });
  expect(peer.db.prepare('SELECT content, frontmatter FROM nodes WHERE id = ?').get('node-5'))
    .toEqual({ content: 'Body', frontmatter: `${header}\n` });
});

it('refreshes summaries through real saves, delete/restore and database reopen without retaining ordinary bodies', () => {
  const peer = createPeer('updates');
  for (const content of ['Ordinary body', `${header}\nBody`, 'Replacement body', `${header}\nChanged body`]) {
    edit(peer, split(content).body);
    setFrontmatter(peer, 'topic', split(content).frontmatter);
    const full = loadWorkspaceListSnapshot(peer.driver, { includePdfOpenings: false })!;
    expect(full.nodesById.topic).toMatchObject(summaries(content));
    const scoped = loadWorkspaceListProjection(peer.driver, { nodeIds: ['topic'], structure: false });
    expect(scoped.nodesById.topic).toMatchObject(summaries(content));
    const reader = new Database(peer.file, { readonly: true });
    try {
      expect(loadWorkspaceListSnapshot(createBetterSqlite3Driver(reader), { includePdfOpenings: false })!
        .nodesById.topic).toMatchObject(summaries(content));
    } finally { reader.close(); }
  }
  softDeleteNodes(peer.driver, { nodeIds: ['topic'], deletedAt: '2026-10-28T00:00:00.000Z' });
  expect(loadWorkspaceListSnapshot(peer.driver)!.nodesById.topic).toMatchObject(summaries(`${header}\nChanged body`));
  restoreNodes(peer.driver, { nodeIds: ['topic'] });
  expect(loadWorkspaceListSnapshot(peer.driver)!.trashedNodeIds).not.toContain('topic');
  expect(loadWorkspaceListSnapshot(peer.driver)!.nodesById.topic).toMatchObject(summaries(`${header}\nChanged body`));
});

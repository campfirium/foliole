// @vitest-environment node
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { applyHighlightImport } from '../../lib/core/database/importHighlightsApply.js';
import { planHighlightImport } from '../../lib/core/database/importHighlightsPlan.js';
import { softDeleteNodes } from '../../lib/core/database/nodeMutations.js';
import { deleteNodesPermanently } from '../../lib/core/database/nodePermanentDeleteMutations.js';
import { applyParentContentChange } from '../../lib/core/database/parentContentMutation.js';
import { groupHighlightSourceBooks } from '../../lib/core/import/highlightSourceBooks.js';
import { parseKindleClippings } from '../../lib/core/import/kindleClippings.js';

import { addTopic, BODY, clipping, excerpts, flushAll, importFile } from './highlightFileImport.testSupport.js';
import { closeLibraries, createPeer, type Peer, startLibraries } from './syncLibrary.testSupport.js';

let peer: Peer;
beforeEach(async () => {
  await startLibraries();
  peer = createPeer('desktop');
  peer.db.exec("ATTACH ':memory:' AS search");
  addTopic(peer, 'topic', BODY);
});
afterEach(closeLibraries);

const RIVER = clipping('Highlight', '10-11', 'The river froze early that year.');
const CHILDREN = clipping('Highlight', '30-31', 'Children crossed it on the way to school.');
const MISSING = clipping('Highlight', '20-21', 'A sentence from another edition.');
const contents = () => excerpts(peer).map(({ content }) => content);

it('places highlights in reading order, keeps unplaced ones last and survives reopening', () => {
  const { plan, result } = importFile(peer, CHILDREN + MISSING + RIVER + clipping('Note', '11', 'Cold'));
  expect(plan.highlights.filter(({ anchored }) => !anchored)).toHaveLength(1);
  expect(result).toMatchObject({ status: 'imported', tooLongCount: 0 });
  expect(excerpts(peer)).toMatchObject([
    { content: 'The river froze early that year.\n※ Cold', place: 'The river froze early that year.', sourceText: null },
    { content: 'Children crossed it on the way to school.', place: 'Children crossed it on the way to school.' },
    { content: 'A sentence from another edition.', place: null, sourceText: 'A sentence from another edition.' }
  ]);
  const reopened = new Database(peer.file, { readonly: true });
  try {
    expect(reopened.prepare("SELECT count(*) FROM nodes WHERE parent_id = 'topic'").pluck().get()).toBe(3);
    expect(reopened.prepare("SELECT content FROM nodes WHERE id = 'topic'").pluck().get()).toBe(BODY);
    expect(reopened.pragma('foreign_key_check')).toEqual([]);
  } finally { reopened.close(); }
});

it('can leave out the highlights whose place was not found', () => {
  importFile(peer, RIVER + MISSING, { includeUnplaced: false });
  expect(contents()).toEqual(['The river froze early that year.']);
});

it('leaves a sentence that occurs twice in the text without a place', () => {
  addTopic(peer, 'repeating', 'Again and again.\n\nSomething else.\n\nAgain and again.');
  importFile(peer, clipping('Highlight', '5-6', 'Again and again.'), { topic: 'repeating' });
  expect(excerpts(peer, 'repeating')).toMatchObject([{ content: 'Again and again.', place: null }]);
});

it('adds only what a grown file gained and puts it where it belongs', () => {
  importFile(peer, CHILDREN);
  const before = excerpts(peer);
  const { plan } = importFile(peer, CHILDREN + clipping('Highlight', '30-31', 'Children crossed it on the way') + RIVER);
  expect(plan).toMatchObject({ alreadyImportedCount: 2 });
  expect(excerpts(peer).slice(1)).toEqual(before);
  expect(contents()[0]).toBe('The river froze early that year.');
  const settled = excerpts(peer);
  expect(importFile(peer, CHILDREN + RIVER).result).toMatchObject({ addedNodeIds: [], notedNodeIds: [] });
  expect(excerpts(peer)).toEqual(settled);
});

it('recognizes a highlight whose range was adjusted after the first import', () => {
  importFile(peer, clipping('Highlight', '30-31', 'Children crossed it'));
  importFile(peer, clipping('Highlight', '30-31', 'Children crossed it') + CHILDREN);
  expect(contents()).toEqual(['Children crossed it']);
});

it('adds a later note only where the user has none', () => {
  importFile(peer, RIVER + CHILDREN);
  const [river, children] = excerpts(peer);
  applyParentContentChange({ driver: peer.driver, nextContent: 'My own wording\n※ My note', nodeId: children!.id,
    updatedAt: '2026-10-03T00:00:00.000Z' });
  const { plan, result } = importFile(peer, RIVER + CHILDREN + clipping('Note', '11', 'Cold') + clipping('Note', '31', 'School'));
  expect(plan.keptNoteCount).toBe(1);
  expect(result).toMatchObject({ addedNodeIds: [], notedNodeIds: [river!.id] });
  expect(contents()).toEqual(['The river froze early that year.\n※ Cold', 'My own wording\n※ My note']);
  expect(peer.db.prepare('SELECT sync_dirty FROM nodes WHERE id = ?').pluck().get(river!.id)).toBe(1);
});

it('does not repeat a passage the user already highlighted', () => {
  const text = 'Children crossed it on the way to school.';
  const from = BODY.indexOf(text);
  addTopic(peer, 'own', text, { parentNodeId: 'topic',
    anchorLink: { id: 'own-anchor', kind: 'highlight', locator: { from, originalText: text, to: from + text.length } } });
  const { plan } = importFile(peer, clipping('Highlight', '30-31', 'crossed it on the way') + clipping('Note', '31', 'School'));
  expect(plan).toMatchObject({ alreadyImportedCount: 1, highlights: [] });
  expect(excerpts(peer)).toMatchObject([{ content: `${text}\n※ School`, id: 'own' }]);
});

it('skips highlights in Trash and brings back permanently deleted ones once', () => {
  importFile(peer, RIVER);
  const id = excerpts(peer)[0]!.id;
  flushAll(peer, '2026-10-02T00:00:00.000Z');
  softDeleteNodes(peer.driver, { deletedAt: '2026-10-03T00:00:00.000Z', nodeIds: [id] });
  expect(importFile(peer, RIVER).plan).toMatchObject({ highlights: [], trashedCount: 1 });
  expect(excerpts(peer)).toEqual([]);

  deleteNodesPermanently(peer.driver, { nodeIds: [id] });
  importFile(peer, RIVER);
  const [again] = excerpts(peer);
  expect(again!.id).not.toBe(id);
  // The group drops old deletion records later; the copy made since then must still be recognized.
  peer.db.exec('DELETE FROM node_sync_tombstones');
  expect(importFile(peer, RIVER).plan).toMatchObject({ alreadyImportedCount: 1, highlights: [] });
  expect(excerpts(peer)).toEqual([again]);
});

it('adds one highlight where the file has several versions of it, with the note of any of them', () => {
  const versions = clipping('Highlight', '30-31', 'Children crossed it') + clipping('Note', '31', 'School')
    + CHILDREN.replace('30-31', '30-32') + clipping('Highlight', '30-31', 'crossed it on the way');
  expect(importFile(peer, versions).plan).toMatchObject({ alreadyImportedCount: 0, samePlaceCount: 2 });
  expect(contents()).toEqual(['Children crossed it on the way to school.\n※ School']);
  expect(importFile(peer, versions).plan).toMatchObject({ alreadyImportedCount: 3, highlights: [], samePlaceCount: 0 });
});

it('keeps a passage around a few words the user highlighted', () => {
  const from = BODY.indexOf('on the way');
  addTopic(peer, 'own', 'on the way', { parentNodeId: 'topic',
    anchorLink: { id: 'own-anchor', kind: 'highlight', locator: { from, originalText: 'on the way', to: from + 10 } } });
  importFile(peer, CHILDREN);
  expect(contents()).toEqual(['on the way', 'Children crossed it on the way to school.']);
});

it('only looks at the topic it imports into, so another topic can take the same highlights', () => {
  addTopic(peer, 'wrong', BODY);
  importFile(peer, RIVER + MISSING, { topic: 'wrong' });
  const wrong = excerpts(peer, 'wrong');
  expect(importFile(peer, RIVER + MISSING).plan).toMatchObject({ alreadyImportedCount: 0, trashedCount: 0 });
  expect(contents()).toEqual(['The river froze early that year.', 'A sentence from another edition.']);
  expect(excerpts(peer, 'wrong')).toEqual(wrong);

  // What one topic has in Trash holds nothing back in another.
  addTopic(peer, 'third', BODY);
  softDeleteNodes(peer.driver, { deletedAt: '2026-10-03T00:00:00.000Z', nodeIds: wrong.map(({ id }) => id) });
  expect(importFile(peer, RIVER + MISSING, { topic: 'third' }).plan).toMatchObject({ alreadyImportedCount: 0, trashedCount: 0 });
  expect(excerpts(peer, 'third')).toHaveLength(2);
  expect(importFile(peer, RIVER + MISSING).plan).toMatchObject({ alreadyImportedCount: 2, highlights: [] });
});

it('writes nothing when the text changed after the preview', () => {
  const book = groupHighlightSourceBooks(parseKindleClippings(RIVER).records)[0]!;
  const plan = planHighlightImport(peer.driver, { book, targetNodeId: 'topic' })!;
  applyParentContentChange({ driver: peer.driver, nextContent: `New opening.\n\n${BODY}`, nodeId: 'topic',
    updatedAt: '2026-10-03T00:00:00.000Z' });
  expect(applyHighlightImport(peer.driver, { book, expectedBodyHash: plan.bodyHash, importedAt: '2026-10-04T00:00:00.000Z',
    includeUnplaced: true, targetNodeId: 'topic' })).toEqual({ status: 'target_changed' });
  expect(excerpts(peer)).toEqual([]);
});

it('offers no import into a highlight or an empty topic', () => {
  importFile(peer, RIVER);
  addTopic(peer, 'empty', '');
  const book = groupHighlightSourceBooks(parseKindleClippings(CHILDREN).records)[0]!;
  for (const targetNodeId of [excerpts(peer)[0]!.id, 'empty', 'unknown']) {
    expect(planHighlightImport(peer.driver, { book, targetNodeId })).toBeNull();
  }
});

// @vitest-environment node
import { afterEach, beforeEach, expect, it } from 'vitest';

import { applyHighlightImport } from '../../lib/core/database/importHighlightsApply.js';
import { planHighlightImport } from '../../lib/core/database/importHighlightsPlan.js';
import { createKindleBookDestinationLookup } from '../../lib/core/database/kindleBookDestination.js';
import { canLinkKindleTopic } from '../../lib/core/database/kindleBookHighlights.js';
import { countNewKindleHighlights, importIntoKindleTopic, kindleBookTopicTitle } from '../../lib/core/database/kindleBookImport.js';
import { softDeleteNodes } from '../../lib/core/database/nodeMutations.js';
import { applyParentContentChange } from '../../lib/core/database/parentContentMutation.js';
import { groupHighlightSourceBooks } from '../../lib/core/import/highlightSourceBooks.js';
import { parseKindleClippings } from '../../lib/core/import/kindleClippings.js';

import { addTopic, BODY, clipping, excerpts, flushAll, importFile } from './highlightFileImport.testSupport.js';
import { closeLibraries, createPeer, joinPeers, type Peer, startLibraries } from './syncLibrary.testSupport.js';
import { syncRequestLibrary as sync } from './syncRequestLibrary.testSupport.js';

let peer: Peer;
beforeEach(async () => {
  await startLibraries();
  peer = createPeer('desktop');
  peer.db.exec("ATTACH ':memory:' AS search");
});
afterEach(closeLibraries);

const RIVER = clipping('Highlight', '10-11', 'The river froze early that year.');
const CHILDREN = clipping('Highlight', '30-31', 'Children crossed it on the way to school.');
const MISSING = clipping('Highlight', '20-21', 'A sentence from another edition.');
const AT = '2026-10-02T00:00:00.000Z';
const LINKED_AT = '2026-10-05T00:00:00.000Z';

const bookOf = (text: string) => groupHighlightSourceBooks(parseKindleClippings(text).records)[0]!;
const destinationOf = (on: Peer, text: string) => createKindleBookDestinationLookup(on.driver)(bookOf(text));
const newCount = (on: Peer, text: string) => countNewKindleHighlights(on.driver, bookOf(text), destinationOf(on, text));

function importBook(on: Peer, text: string, importedAt = AT) {
  importIntoKindleTopic(on.driver, { book: bookOf(text), importedAt });
  return destinationOf(on, text)!;
}

function link(on: Peer, kindleTopicId: string, targetNodeId = 'topic', text?: string) {
  const book = text ? bookOf(text) : null;
  const plan = planHighlightImport(on.driver, { book, kindleTopicId, targetNodeId })!;
  return applyHighlightImport(on.driver, { book, expectedBodyHash: plan.bodyHash, importedAt: LINKED_AT, includeUnplaced: true,
    kindleTopicId, targetNodeId });
}

const row = (id: string, on = peer) => on.db.prepare('SELECT title, content, parent_id, deleted_at FROM nodes WHERE id = ?').get(id) as
  { content: string; deleted_at: string | null; parent_id: string | null; title: string };
const contents = (parentNodeId: string, on = peer) => excerpts(on, parentNodeId).map(({ content }) => content);

it('puts a book without its text into a topic of its own in the Kindle folder, in book order', () => {
  addTopic(peer, 'The Long Winter', BODY);
  const topicId = importBook(peer, CHILDREN + RIVER + clipping('Note', '11', 'Cold'));
  expect(row(topicId).title).toBe('The Long Winter (Kindle)');
  expect(row(row(topicId).parent_id!)).toMatchObject({ parent_id: null, title: 'Kindle' });
  expect(contents(topicId)).toEqual(['The river froze early that year.\n※ Cold', 'Children crossed it on the way to school.']);
  // A topic that only has the same title is not taken for the book.
  expect(excerpts(peer, 'The Long Winter')).toEqual([]);
  expect(kindleBookTopicTitle('河流简史')).toBe('河流简史（Kindle）');
  expect([...kindleBookTopicTitle('书'.repeat(200))]).toHaveLength(100);
});

it('adds only new highlights the next time, wherever the topic is and whatever it is called', () => {
  const topicId = importBook(peer, RIVER + CHILDREN);
  const [river] = excerpts(peer, topicId);
  applyParentContentChange({ driver: peer.driver, nextContent: 'My own words', nodeId: river!.id, updatedAt: AT });
  peer.db.prepare("UPDATE nodes SET title = 'Renamed', parent_id = NULL WHERE id = ?").run(topicId);
  expect(newCount(peer, RIVER + CHILDREN)).toBe(0);
  expect(newCount(peer, RIVER + CHILDREN + MISSING)).toBe(1);
  expect(importBook(peer, RIVER + CHILDREN + MISSING)).toBe(topicId);
  expect(contents(topicId)).toEqual(['My own words', 'A sentence from another edition.', 'Children crossed it on the way to school.']);
});

it('leaves out a highlight in Trash, but starts again after the whole topic went there', () => {
  const topicId = importBook(peer, RIVER + CHILDREN);
  const [river, children] = excerpts(peer, topicId).map(({ id }) => id);
  softDeleteNodes(peer.driver, { deletedAt: AT, nodeIds: [river!] });
  expect(newCount(peer, RIVER + CHILDREN)).toBe(0);
  softDeleteNodes(peer.driver, { deletedAt: LINKED_AT, nodeIds: [topicId, children!] });
  expect(destinationOf(peer, RIVER + CHILDREN)).toBeNull();
  expect(newCount(peer, RIVER + CHILDREN)).toBe(2);
  const again = importBook(peer, RIVER + CHILDREN, LINKED_AT);
  expect(again).not.toBe(topicId);
  expect(contents(again)).toHaveLength(2);
});

it('sends new highlights to the original a book was imported into or linked with', () => {
  addTopic(peer, 'topic', BODY);
  importFile(peer, RIVER);
  expect(destinationOf(peer, RIVER + CHILDREN)).toBe('topic');
  expect(newCount(peer, RIVER)).toBe(0);
  expect(newCount(peer, RIVER + CHILDREN + clipping('Highlight', '30-31', 'Children crossed it'))).toBe(1);
});

it('moves highlights into the original with everything that hangs on them and retires the topic', () => {
  addTopic(peer, 'topic', BODY);
  const topicId = importBook(peer, CHILDREN + MISSING + RIVER);
  const [river, missing, children] = excerpts(peer, topicId).map(({ id }) => id);
  applyParentContentChange({ driver: peer.driver, nextContent: 'Edited\n※ Mine', nodeId: river!, updatedAt: AT });
  addTopic(peer, 'below', 'Further thoughts', { parentNodeId: river! });
  addTopic(peer, 'notes', `See [[node-id:${topicId}|winter]], [[The Long Winter (Kindle)]] and foliole://node/${topicId}`);
  peer.db.prepare(`INSERT INTO node_reading (node_id, interval_duration_ms, interval_growth_factor, last_handled_at, next_at, priority,
    repetition_count, state) VALUES (?, 1000, 2, ?, ?, 3, 4, 'active')`).run(topicId, AT, LINKED_AT);
  expect(canLinkKindleTopic(peer.driver, topicId)).toBe(true);
  expect(link(peer, topicId)).toMatchObject({ addedNodeIds: [], status: 'imported', topicTrashed: true });
  expect(excerpts(peer)).toMatchObject([
    { content: 'Edited\n※ Mine', id: river, place: 'The river froze early that year.' },
    { id: children, place: 'Children crossed it on the way to school.' },
    { id: missing, place: null, sourceText: 'A sentence from another edition.' }
  ]);
  expect(row('topic').content).toBe(BODY);
  expect(row('below').parent_id).toBe(river);
  expect(row(topicId).deleted_at).toBe(LINKED_AT);
  expect(row('notes').content).toBe('See [[node-id:topic|winter]], [[node-id:topic|The Long Winter (Kindle)]] and foliole://node/topic');
  expect(peer.db.prepare("SELECT repetition_count, next_at FROM node_reading WHERE node_id = 'topic'").get())
    .toEqual({ next_at: LINKED_AT, repetition_count: 4 });
  expect(destinationOf(peer, CHILDREN + MISSING + RIVER)).toBe('topic');
  expect(newCount(peer, CHILDREN + MISSING + RIVER)).toBe(0);
  expect(importFile(peer, CHILDREN + MISSING + RIVER).result).toMatchObject({ addedNodeIds: [] });
});

it('keeps an emptied topic that must not go to Trash', () => {
  addTopic(peer, 'topic', BODY);
  const topicId = importBook(peer, RIVER);
  const plan = planHighlightImport(peer.driver, { kindleTopicId: topicId, targetNodeId: 'topic' })!;
  expect(applyHighlightImport(peer.driver, { expectedBodyHash: plan.bodyHash, importedAt: LINKED_AT, includeUnplaced: true,
    keepKindleTopic: true, kindleTopicId: topicId, targetNodeId: 'topic' })).toMatchObject({ topicTrashed: false });
  expect(contents('topic')).toEqual(['The river froze early that year.']);
  expect(row(topicId).deleted_at).toBeNull();
});

it('keeps a topic the user wrote in, and the links to it', () => {
  addTopic(peer, 'topic', BODY);
  const topicId = importBook(peer, RIVER);
  addTopic(peer, 'notes', `[[node-id:${topicId}]]`);
  applyParentContentChange({ driver: peer.driver, nextContent: 'My summary', nodeId: topicId, updatedAt: AT });
  expect(link(peer, topicId)).toMatchObject({ topicTrashed: false });
  expect(excerpts(peer)).toHaveLength(1);
  expect(row(topicId).deleted_at).toBeNull();
  expect(row('notes').content).toBe(`[[node-id:${topicId}]]`);
  expect(canLinkKindleTopic(peer.driver, topicId)).toBe(false);
  expect(destinationOf(peer, RIVER)).toBe('topic');
});

it('does not repeat a highlight the original already has, unless the user worked on the copy', () => {
  addTopic(peer, 'topic', BODY);
  importFile(peer, RIVER + CHILDREN);
  const topicId = importIntoKindleTopic(peer.driver, { book: bookOf(RIVER + CHILDREN), importedAt: AT }).changedNodeIds[1]!;
  const edited = excerpts(peer, topicId)[1]!.id;
  applyParentContentChange({ driver: peer.driver, nextContent: 'Worked on', nodeId: edited, updatedAt: AT });
  expect(link(peer, topicId)).toMatchObject({ movedNodeIds: [edited], topicTrashed: true });
  expect(contents('topic')).toHaveLength(3);
});

it('brings a repeated highlight over when its copy has a Kindle note', () => {
  addTopic(peer, 'topic', BODY);
  const note = clipping('Note', '11', 'Cold');
  importFile(peer, RIVER);
  const topicId = importBook(peer, RIVER + note);
  expect(link(peer, topicId)).toMatchObject({ movedNodeIds: [expect.any(String)] });
  expect(contents('topic')).toContain('The river froze early that year.\n※ Cold');
});

it('takes the waiting highlights along when the file is imported into the original', () => {
  addTopic(peer, 'topic', BODY);
  const topicId = importBook(peer, RIVER);
  expect(link(peer, topicId, 'topic', RIVER + CHILDREN)).toMatchObject({ movedNodeIds: [expect.any(String)], addedNodeIds: [expect.any(String)] });
  expect(contents('topic')).toEqual(['The river froze early that year.', 'Children crossed it on the way to school.']);
  expect(row(topicId).deleted_at).toBe(LINKED_AT);
});

it('changes nothing when the topic gained a highlight after the preview', () => {
  addTopic(peer, 'topic', BODY);
  const topicId = importBook(peer, RIVER);
  const plan = planHighlightImport(peer.driver, { kindleTopicId: topicId, targetNodeId: 'topic' })!;
  importBook(peer, RIVER + CHILDREN);
  expect(applyHighlightImport(peer.driver, { expectedBodyHash: plan.bodyHash, importedAt: LINKED_AT, includeUnplaced: true,
    kindleTopicId: topicId, targetNodeId: 'topic' })).toEqual({ status: 'target_changed' });
  expect(contents(topicId)).toHaveLength(2);
  expect(excerpts(peer)).toEqual([]);
});

it('ends with one topic and one copy when two computers import the same file, also after linking', async () => {
  const other = createPeer('other');
  joinPeers(peer, other);
  addTopic(peer, 'topic', BODY);
  flushAll(peer, AT);
  await sync(peer, other);
  const settle = async (at: string) => {
    for (const each of [peer, other]) flushAll(each, at);
    for (let round = 0; round < 3; round += 1) { await sync(peer, other); await sync(other, peer); }
  };
  const topicId = importBook(peer, RIVER);
  expect(importBook(other, RIVER + CHILDREN)).toBe(topicId);
  await settle(AT);
  for (const each of [peer, other]) expect(contents(topicId, each)).toHaveLength(2);
  link(peer, topicId);
  await settle(LINKED_AT);
  expect(contents('topic', other)).toEqual(contents('topic'));
  expect(contents('topic', other)).toHaveLength(2);
  expect(row(topicId, other).deleted_at).not.toBeNull();
  expect(newCount(other, RIVER + CHILDREN)).toBe(0);
});

// @vitest-environment node
import { afterEach, beforeEach, expect, it } from 'vitest';

import { replaceImportedHighlightNodes } from '../../lib/core/database/importPipelineHighlightNodes.js';
import { writeNodeBody } from '../../lib/core/database/nodeBodyMutation.js';
import { readBodyPartIds } from '../../lib/core/database/partitionedNodeBody.js';
import { partitionStoredNodeBody } from '../../lib/core/database/partitionedNodeBodyMutation.js';

import { addTopic, BODY, clipping, excerpts, importFile } from './highlightFileImport.testSupport.js';
import { closeLibraries, createPeer, type Peer, startLibraries } from './syncLibrary.testSupport.js';

const at = '2026-10-03T00:00:00.000Z';
const RIVER = clipping('Highlight', '10-11', 'The river froze early that year.');
const FERRY = clipping('Highlight', '40-41', 'The ferry was sold for timber.');
const MISSING = clipping('Highlight', '20-21', 'A sentence from another edition.');

let peer: Peer;
beforeEach(async () => {
  await startLibraries();
  peer = createPeer('desktop');
  peer.db.exec("ATTACH ':memory:' AS search");
  addTopic(peer, 'book', '# The Long Winter');
  addTopic(peer, 'first', BODY, { parentNodeId: 'book' });
  addTopic(peer, 'second', 'The ferry was sold for timber.\n\nNobody spoke of the bridge again.', { parentNodeId: 'book' });
});
afterEach(closeLibraries);

it('puts each highlight into its chapter and the ones not found at the end of the book', () => {
  const { result } = importFile(peer, FERRY + RIVER + MISSING, { topic: 'book' });
  expect(result).toMatchObject({ parentNodeIds: ['book', 'first', 'second'], status: 'imported', tooLongCount: 0 });
  expect(excerpts(peer, 'first')).toMatchObject([{ place: 'The river froze early that year.' }]);
  expect(excerpts(peer, 'second')).toMatchObject([{ place: 'The ferry was sold for timber.' }]);
  const order = peer.driver.queryAll<{ id: string }>("SELECT id FROM nodes WHERE parent_id = 'book'");
  expect(order).toHaveLength(3);
  expect(importFile(peer, FERRY + RIVER + MISSING, { topic: 'book' }).plan).toMatchObject({ alreadyImportedCount: 3, highlights: [] });
});

it('leaves a sentence that two chapters share without a place', () => {
  const shared = clipping('Highlight', '30-31', 'Nobody spoke of the bridge again.');
  expect(importFile(peer, shared, { topic: 'book' }).plan.highlights).toMatchObject([{ passage: null }]);
});

it('settles a repeated sentence by page when the file has no locations', () => {
  const text = (name: string) => Array.from({ length: 300 }, (_, index) => `Sentence ${index} belongs to ${name} alone.`).join('\n\n');
  const repeated = 'Nobody knew what the bell was for.';
  addTopic(peer, 'paged', '# Pages');
  for (const name of ['north', 'south']) addTopic(peer, name, `${text(name)}\n\n${repeated}\n\n${text(`${name} shore`)}`, { parentNodeId: 'paged' });
  const onPage = (page: number, body: string) => clipping('Highlight', '1-1', body).replace('Location 1-1', `page ${page}`);
  const file = onPage(1, 'Sentence 5 belongs to north alone.') + onPage(49, 'Sentence 290 belongs to north shore alone.')
    + onPage(51, 'Sentence 5 belongs to south alone.') + onPage(99, 'Sentence 290 belongs to south shore alone.');
  const { plan } = importFile(peer, file + onPage(75, repeated), { topic: 'paged' });
  expect(plan.highlights.map(({ passage }) => passage?.nodeId)).toEqual(['north', 'north', 'south', 'south', 'south']);
});

it('respects what the user highlighted in a chapter', () => {
  const text = 'The ferry was sold for timber.';
  addTopic(peer, 'own', text, { parentNodeId: 'second',
    anchorLink: { id: 'own-anchor', kind: 'highlight', locator: { from: 0, originalText: text, to: text.length } } });
  expect(importFile(peer, FERRY, { topic: 'book' }).plan).toMatchObject({ alreadyImportedCount: 1, highlights: [] });
});

it('finds highlights in every part of a very long text', () => {
  const filler = Array.from({ length: 30_000 }, (_, index) => `Paragraph ${index} of a very long book that has no chapters.`).join('\n\n');
  addTopic(peer, 'long', '');
  writeNodeBody({ driver: peer.driver, nodeId: 'long', title: 'long', updatedAt: at,
    content: `The river froze early that year.\n\n${filler}\n\nThe ferry was sold for timber.` });
  partitionStoredNodeBody(peer.driver, 'long', at, { retireEmptyParts: true });
  const parts = readBodyPartIds(peer.driver, 'long');
  expect(parts.length).toBeGreaterThan(0);
  const { plan } = importFile(peer, RIVER + FERRY, { topic: 'long' });
  expect(new Set(plan.highlights.map(({ passage }) => passage?.nodeId)).size).toBe(2);
  expect(excerpts(peer, parts.at(-1)).map(({ place }) => place)).toContain('The ferry was sold for timber.');
});

it('moves imported highlights along when the source of the text is updated', () => {
  importFile(peer, FERRY, { topic: 'book' });
  const [ferry] = excerpts(peer, 'second');
  const update = (parentContent: string) => replaceImportedHighlightNodes({ driver: peer.driver, highlights: [], importedAt: at,
    parentContent, parentNodeId: 'second' });
  update('A new opening.\n\nThe ferry was sold for timber.');
  expect(excerpts(peer, 'second')).toMatchObject([{ id: ferry!.id, place: 'The ferry was sold for timber.' }]);
  update('The chapter was rewritten.');
  expect(excerpts(peer, 'second')).toMatchObject([{ id: ferry!.id, place: null, sourceText: 'The ferry was sold for timber.' }]);
  update('The ferry was sold for timber. Again.');
  expect(excerpts(peer, 'second')).toMatchObject([{ id: ferry!.id, place: 'The ferry was sold for timber.', sourceText: null }]);
});

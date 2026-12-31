// @vitest-environment node
import { afterEach, beforeEach, expect, it } from 'vitest';

import { addTopic, BODY, clipping, excerpts, flushAll, importFile } from './highlightFileImport.testSupport.js';
import { closeLibraries, createPeer, joinPeers, type Peer, startLibraries } from './syncLibrary.testSupport.js';
import { syncRequestLibrary as sync } from './syncRequestLibrary.testSupport.js';

beforeEach(startLibraries);
afterEach(closeLibraries);

const EARLY = clipping('Highlight', '10-11', 'The river froze early that year.')
  + clipping('Highlight', '20-21', 'A sentence from another edition.');
const LATE = `${EARLY}${clipping('Note', '11', 'Cold')}${clipping('Highlight', '30-31', 'Children crossed it on the way to school.')}`;

async function twoComputers() {
  const [left, right] = [createPeer('left'), createPeer('right')];
  joinPeers(left, right);
  addTopic(left, 'topic', BODY);
  flushAll(left, '2026-10-01T00:00:00.000Z');
  await sync(left, right);
  return [left, right] as const;
}

async function settle(first: Peer, second: Peer) {
  for (let round = 0; round < 3; round += 1) {
    await sync(first, second);
    await sync(second, first);
  }
}

it.each([['left', 0], ['right', 1]] as const)(
  'keeps one copy when two computers imported different stages of the file, %s syncing first', async (_name, first) => {
    const peers = await twoComputers();
    importFile(peers[0], EARLY, { importedAt: '2026-10-02T00:00:00.000Z' });
    importFile(peers[1], LATE, { importedAt: '2026-10-03T00:00:00.000Z' });
    flushAll(peers[0], '2026-10-02T00:00:00.000Z');
    flushAll(peers[1], '2026-10-03T00:00:00.000Z');
    await settle(peers[first], peers[1 - first]!);
    const shown = excerpts(peers[0]);
    expect(excerpts(peers[1])).toEqual(shown);
    expect(shown).toMatchObject([
      { place: 'The river froze early that year.', sourceText: null },
      { content: 'Children crossed it on the way to school.', place: 'Children crossed it on the way to school.' },
      { content: 'A sentence from another edition.', place: null, sourceText: 'A sentence from another edition.' }
    ]);
    // Importing the latest file once more settles the note, whichever copy sync kept.
    importFile(peers[0], LATE, { importedAt: '2026-10-04T00:00:00.000Z' });
    flushAll(peers[0], '2026-10-04T00:00:00.000Z');
    await settle(peers[0], peers[1]);
    for (const peer of peers) {
      expect(excerpts(peer).map(({ content }) => content)[0]).toBe('The river froze early that year.\n※ Cold');
      expect(excerpts(peer)).toHaveLength(3);
    }
  });

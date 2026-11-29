// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { parseSearchAliasDocument } from '../../lib/core/search/searchAliasDocument.js';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import type { RestorePeer } from './requestSyncRestoreRecovery.testSupport.js';
import { writeSettingRecord } from './settingRecords.js';
import { afterMerge, before, mergeFixture, STARTERS } from './syncGroupMerge.testSupport.js';

let fixture: Awaited<ReturnType<typeof mergeFixture>>;
beforeEach(async () => { fixture = await mergeFixture(); });
afterEach(() => fixture.close());

const KEY = 'search_aliases_document';

function write(peer: RestorePeer, text: string, updatedAt: string) {
  writeSettingRecord(createBetterSqlite3Driver(peer.sqlite),
    { key: KEY, valueJson: JSON.stringify({ version: 1, text }), updatedAt });
}

function read(peer: RestorePeer) {
  const value = peer.sqlite.prepare('SELECT value_json FROM setting_records WHERE key = ?').pluck().get(KEY) as string;
  return (JSON.parse(value) as { text: string }).text;
}

/** Both sides must hold the same text once the rounds settle. */
async function sync(starter: string) {
  await fixture.syncObjects(starter, 'setting');
  expect(read(fixture.group)).toBe(read(fixture.joiner));
  return read(fixture.joiner);
}

describe.each(STARTERS)('search synonyms written on both sides, rounds started by the %s', (starter) => {
  it.each([['older', 1, 2], ['newer', 2, 1]])('keeps both lists when the joining one is %s', async (_age, mine, theirs) => {
    write(fixture.joiner, 'Atlas | Mapbook\n', before(mine));
    write(fixture.group, 'Tome | Volume\n', before(theirs));
    fixture.merge();

    expect(await sync(starter)).toBe('Tome | Volume\nAtlas | Mapbook\n');
  });

  it('keeps a repeated line once and joins lines that share a spelling', async () => {
    write(fixture.joiner, '# Mine\natlas|mapbook\nDisney | Mickey\nfilm | movie\n', before(1));
    write(fixture.group, '# Mine\nAtlas | Mapbook\nDisney | Mouse\nmovie | cinema\n', before(2));
    fixture.merge();

    const text = await sync(starter);

    expect(text).toBe('# Mine\nAtlas | Mapbook\nDisney | Mouse | Mickey\nmovie | cinema | film\n');
    expect(parseSearchAliasDocument(text).groups).toHaveLength(3);
  });

  it('keeps a line removed after both lists were combined', async () => {
    write(fixture.joiner, 'Atlas | Mapbook\n', before(1));
    write(fixture.group, 'Tome | Volume\n', before(2));
    fixture.merge();
    await sync(starter);
    write(fixture.group, 'Tome | Volume\n', afterMerge());

    expect(await sync(starter)).toBe('Tome | Volume\n');
  });

  it('gives the group the joining list when it had none', async () => {
    write(fixture.joiner, 'Atlas | Mapbook\n', before(1));
    fixture.merge();

    expect(await sync(starter)).toBe('Atlas | Mapbook\n');
  });

  it('keeps only the newer list without a merge', async () => {
    write(fixture.joiner, 'Atlas | Mapbook\n', before(1));
    write(fixture.group, 'Tome | Volume\n', before(2));

    expect(await sync(starter)).toBe('Tome | Volume\n');
  });

  it('falls back to the newer value when one list cannot be read', async () => {
    write(fixture.joiner, 'Atlas |\n', before(1));
    write(fixture.group, 'Tome | Volume\n', before(2));
    fixture.merge();

    expect(await sync(starter)).toBe('Tome | Volume\n');
  });
});

// @vitest-environment node
import { afterEach, expect, it } from 'vitest';

import { createCompanionRequestFixture } from '../../../../../test/companionRequestSync.testSupport.js';

import { currentCompanionRequestSyncDatabaseHost } from './companionRequestSyncDatabaseHost.js';

let phone: Awaited<ReturnType<typeof createCompanionRequestFixture>> | undefined;
afterEach(async () => { await phone?.close(); phone = undefined; });

const NOTES = ['placement-moved', 'placement-untouched'];

async function receiveNotes() {
  phone = await createCompanionRequestFixture();
  for (const nodeId of NOTES) await phone.fixture.right.seed({ nodeId, title: 'Note', content: 'Body' });
  await phone.sync();
  return phone;
}

function row(host: NonNullable<typeof phone>, nodeId: string) {
  return host.sqlite.prepare(`SELECT n.sync_dirty, n.current_version_id, v.snapshot_json FROM nodes n
    JOIN node_sync_versions v ON v.version_id = n.current_version_id WHERE n.id = ?`).get(nodeId) as
    { sync_dirty: number; current_version_id: string; snapshot_json: string };
}

/** What applying a sync leaves behind when it rehomes a note whose folder is gone. */
function rehomeWithoutVersion(host: NonNullable<typeof phone>) {
  host.sqlite.prepare("UPDATE nodes SET parent_id = NULL, sync_dirty = 1 WHERE id = 'placement-moved'").run();
  host.sqlite.prepare("UPDATE nodes SET sync_dirty = 1 WHERE id = 'placement-untouched'").run();
}

it.each(['readSnapshot', 'write'] as const)('versions a rehomed note before the phone sync %s', async access => {
  const host = await receiveNotes();
  // The notes arrive at the root, so first place one in a folder, in the row and its version alike.
  host.sqlite.prepare("UPDATE nodes SET parent_id = 'placement-untouched' WHERE id = 'placement-moved'").run();
  host.sqlite.prepare("UPDATE node_sync_versions SET snapshot_json = json_set(snapshot_json, '$.parent_id', 'placement-untouched') " +
    'WHERE version_id = (SELECT current_version_id FROM nodes WHERE id = ?)').run('placement-moved');
  const before = NOTES.map(nodeId => row(host, nodeId));
  rehomeWithoutVersion(host);

  await (await currentCompanionRequestSyncDatabaseHost())[access](async () => undefined);

  const [moved, untouched] = NOTES.map(nodeId => row(host, nodeId));
  expect(moved).toMatchObject({ sync_dirty: 0 });
  expect(moved!.current_version_id).not.toBe(before[0]!.current_version_id);
  expect(JSON.parse(moved!.snapshot_json).parent_id).toBeNull();
  // A mark that changed nothing about the node's place stays unpublished.
  expect(untouched).toMatchObject({ sync_dirty: 1, current_version_id: before[1]!.current_version_id });
});

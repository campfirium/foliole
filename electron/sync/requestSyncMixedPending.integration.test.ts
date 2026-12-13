// @vitest-environment node
import { expect, it } from 'vitest';

import { applyConvergentSyncNodesWithDbPort } from '../../lib/core/sync/syncNodeConvergence.js';
import { loadSyncUnsyncedItems } from '../../lib/core/sync/syncUnsyncedItems.js';
import { restoreFixture } from '../database/requestSyncRestoreRecovery.testSupport.js';
import { textBranch } from '../database/topicTextState.testSupport.js';

import { record, startSyncRound, syncServer } from './requestSyncDatabaseHttp.testSupport.js';

it('keeps a missing body pending alongside a separate rejection until each is repaired', async () => {
  const fixture = await restoreFixture();
  const source = fixture.peer('source');
  const target = fixture.peer('target');
  const server = syncServer(source, target);
  try {
    const missing = record('missing', 'missing-v1');
    for (const peer of [source, target]) {
      await applyConvergentSyncNodesWithDbPort(peer.db, [missing]);
      peer.sqlite.prepare(`UPDATE node_sync_versions SET body_text = NULL,
        snapshot_json = json_set(snapshot_json, '$.content', NULL) WHERE object_id = 'missing'`).run();
    }
    const body = textBranch('large-v1', 'x'.repeat(1_048_577));
    const large = { ...body, object_id: 'large', snapshot: { ...body.snapshot, id: 'large' } };
    await applyConvergentSyncNodesWithDbPort(source.db, [large]);
    const run = await startSyncRound(server, source, target, []);
    const pendingIds = async () => (await loadSyncUnsyncedItems(source.db))
      .flatMap(group => group.items.map(item => item.globalId)).sort();
    const mixed = await run();
    source.reopen();
    expect(await pendingIds()).toEqual(['large', 'missing']);
    expect(mixed).toMatchObject({ complete: false, pending: 2, madeProgress: false });
    expect(mixed.onlyRejectedObjectsPending).toBeFalsy();

    source.sqlite.prepare(`UPDATE node_sync_versions SET body_text = ?,
      snapshot_json = json_set(snapshot_json, '$.content', ?) WHERE object_id = 'missing'`)
      .run(missing.body_text, missing.body_text);
    expect(await run()).toMatchObject({ complete: false, pending: 1, madeProgress: true, onlyRejectedObjectsPending: true });
    expect(await pendingIds()).toEqual(['large']);
    await applyConvergentSyncNodesWithDbPort(source.db, [record('large', 'large-v2', large)]);
    expect(await run()).toMatchObject({ complete: true, pending: 0 });
    expect(await pendingIds()).toEqual([]);
    target.reopen();
    expect(target.sqlite.prepare("SELECT body_text FROM node_sync_versions WHERE version_id = 'missing-v1'")
      .pluck().get()).toBe(missing.body_text);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await fixture.close();
  }
});

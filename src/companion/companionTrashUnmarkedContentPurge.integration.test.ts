import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { prepareCompanionBatchPurge, purgeCompanionTrashBatch } from '../shared/platform/companion/runtime/companionWorkspaceBatchPurge';
import { mutateCompanionWorkspace } from '../shared/platform/companion/runtime/companionWorkspaceMutations';
import { loadCompanionWorkspaceSyncState } from '../shared/platform/companionWorkspaceSync';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

let library: Awaited<ReturnType<typeof createSearchLibrary>>;

beforeEach(async () => {
  library = await createSearchLibrary(0);
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'box', kind: 'folder', parentNodeId: null, title: 'box' });
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'topic', kind: 'topic', parentNodeId: 'box', title: 'topic' });
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'excerpt', kind: 'topic', parentNodeId: 'topic', title: 'excerpt' });
  await mutateCompanionWorkspace({ type: 'delete', nodeId: 'topic' });
  // The shape an earlier Agent Control deletion synced over: only the Topic itself is marked.
  library.database.prepare("UPDATE nodes SET deleted_at = NULL WHERE id = 'excerpt'").run();
});
afterEach(async () => { await library.close(); });

it('empties a trashed Topic together with the unmarked content below it', async () => {
  const { nodesById } = (await loadCompanionWorkspaceSyncState()).workspace_snapshot!;
  const plan = prepareCompanionBatchPurge(nodesById, [{ id: 'topic', version: nodesById.topic!.currentVersionId! }]);

  await purgeCompanionTrashBatch(plan!);

  expect(library.database.prepare("SELECT id FROM nodes WHERE id IN ('topic', 'excerpt')").all()).toEqual([]);
});

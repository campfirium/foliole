// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { replayCompanionFlowHistory } from '../shared/platform/companion/runtime/companionFlowHistory';
import { companionFlowHistoryKey } from '../shared/platform/companion/runtime/companionFlowHistoryStore';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { mutateCompanionWorkspace } from '../shared/platform/companion/runtime/companionWorkspaceMutations';
import { loadCompanionWorkspaceSyncState } from '../shared/platform/companionWorkspaceSync';
import { createEmptyReviewSession } from '../store/workspaceReviewReading';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

let library: Awaited<ReturnType<typeof createSearchLibrary>>;
const key = companionFlowHistoryKey('Search');
const deletedAt = async (id: string) => (await loadCompanionWorkspaceSyncState()).workspace_snapshot!.nodesById[id]!.deletedAt ?? null;
const replay = (mode: 'undo' | 'redo') => replayCompanionFlowHistory(key, mode, createEmptyReviewSession());

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-10-25T08:00:00.000Z');
  library = await createSearchLibrary(0);
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'folder', kind: 'folder', parentNodeId: null, title: 'Folder' });
  for (const nodeId of ['early', 'late']) {
    await mutateCompanionWorkspace({ type: 'create', nodeId, kind: 'topic', parentNodeId: 'folder', title: nodeId });
  }
});
afterEach(async () => { vi.useRealTimers(); await library.close(); });

it('keeps the time of an earlier separate deletion when its folder moves to Trash', async () => {
  await mutateCompanionWorkspace({ type: 'delete', nodeId: 'early' });
  const early = await deletedAt('early');
  vi.setSystemTime('2026-10-26T08:00:00.000Z');
  await mutateCompanionWorkspace({ type: 'delete', nodeId: 'folder' });
  const folder = await deletedAt('folder');
  expect(folder).not.toBe(early);
  expect(await deletedAt('late')).toBe(folder);
  expect(await deletedAt('early')).toBe(early);

  await replay('undo');
  expect([await deletedAt('folder'), await deletedAt('late'), await deletedAt('early')]).toEqual([null, null, early]);
  await replay('redo');
  expect([await deletedAt('folder'), await deletedAt('late'), await deletedAt('early')]).toEqual([folder, folder, early]);
});

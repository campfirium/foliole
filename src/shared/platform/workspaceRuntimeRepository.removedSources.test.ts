import { beforeEach, expect, it, vi } from 'vitest';

import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';

const mocks = vi.hoisted(() => ({
  logRuntimeError: vi.fn(),
  invalidateRuntimeRemovedSources: vi.fn(),
  refreshRuntimeRemovedSourceCaches: vi.fn(),
  runtimeInvoke: vi.fn()
}));

vi.mock('./removedSourcesRuntimeRepository', () => ({
  invalidateRuntimeRemovedSources: mocks.invalidateRuntimeRemovedSources,
  refreshRuntimeRemovedSourceCaches: mocks.refreshRuntimeRemovedSourceCaches
}));

vi.mock('./runtimeInvoke', () => ({
  getRuntimeInvoke: () => mocks.runtimeInvoke
}));

vi.mock('./runtimeLogging', () => ({
  logRuntimeError: mocks.logRuntimeError
}));

vi.mock('./runtime', () => ({
  isDesktopRuntime: () => true
}));

import { deleteWorkspaceNodesPermanently } from './workspaceRuntimeRepository';

beforeEach(() => {
  mocks.logRuntimeError.mockReset();
  mocks.invalidateRuntimeRemovedSources.mockReset();
  mocks.refreshRuntimeRemovedSourceCaches.mockReset();
  mocks.runtimeInvoke.mockReset();
});

it('only invalidates the Removed list and refreshes caches in the background after permanent delete', async () => {
  mocks.runtimeInvoke.mockResolvedValue({ removedNodeIds: ['node-1'] });
  mocks.refreshRuntimeRemovedSourceCaches.mockResolvedValue(undefined);

  await expect(deleteWorkspaceNodesPermanently({ nodeIds: ['node-1'] })).resolves.toEqual({
    removedNodeIds: ['node-1']
  });

  expect(mocks.runtimeInvoke).toHaveBeenCalledWith(NATIVE_COMMANDS.deleteNodesPermanently, {
    nodeIds: ['node-1']
  });
  expect(mocks.invalidateRuntimeRemovedSources).toHaveBeenCalledTimes(1);
  expect(mocks.refreshRuntimeRemovedSourceCaches).toHaveBeenCalledTimes(1);
});

it('keeps permanent delete synced when Removed refresh fails', async () => {
  const refreshError = new Error('refresh failed');
  mocks.runtimeInvoke.mockResolvedValue({ removedNodeIds: ['node-1'] });
  mocks.refreshRuntimeRemovedSourceCaches.mockRejectedValue(refreshError);

  await deleteWorkspaceNodesPermanently({ nodeIds: ['node-1'] });

  await vi.waitFor(() => {
    expect(mocks.logRuntimeError).toHaveBeenCalledWith('runtime post-sync refresh failed', {
      action: 'sync_delete_nodes_permanently_post_refresh',
      area: 'native',
      command: NATIVE_COMMANDS.deleteNodesPermanently,
      error: refreshError,
      fallback: 'keep_cached'
    });
  });
  expect(mocks.runtimeInvoke).toHaveBeenCalledWith(NATIVE_COMMANDS.deleteNodesPermanently, {
    nodeIds: ['node-1']
  });
});

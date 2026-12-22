import { beforeEach, expect, it, vi } from 'vitest';

import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';

const mocks = vi.hoisted(() => ({
  logRuntimeError: vi.fn(),
  invalidateRuntimeRemovedSources: vi.fn(),
  runtimeInvoke: vi.fn()
}));

vi.mock('./removedSourcesRuntimeRepository', () => ({
  invalidateRuntimeRemovedSources: mocks.invalidateRuntimeRemovedSources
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
  mocks.runtimeInvoke.mockReset();
});

it('only invalidates the Removed list after permanent delete', async () => {
  mocks.runtimeInvoke.mockResolvedValue({ removedNodeIds: ['node-1'] });

  await expect(deleteWorkspaceNodesPermanently({ nodeIds: ['node-1'] })).resolves.toEqual({
    removedNodeIds: ['node-1']
  });

  expect(mocks.runtimeInvoke).toHaveBeenCalledWith(NATIVE_COMMANDS.deleteNodesPermanently, {
    nodeIds: ['node-1']
  });
  expect(mocks.invalidateRuntimeRemovedSources).toHaveBeenCalledTimes(1);
});

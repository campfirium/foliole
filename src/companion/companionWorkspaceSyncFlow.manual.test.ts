import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createSyncState,
  resetCompanionWorkspaceSyncFlowMocks,
  syncPlatformMock
} from './companionWorkspaceSyncFlow.testHarness';

describe('manual companion workspace sync', () => {
  beforeEach(resetCompanionWorkspaceSyncFlowMocks);

  it('resolves the saved desktop target while automatic participation is paused', async () => {
    const { tryForegroundAutoSync } = await import('./companionWorkspaceSyncFlow');

    await tryForegroundAutoSync({
      cancelled: () => false,
      setError: vi.fn(),
      setState: vi.fn(),
      setSyncProgress: vi.fn(),
      setStatus: vi.fn(),
      state: createSyncState(),
      triggerReason: 'manual'
    });

    expect(syncPlatformMock.resolveReachableCompanionWorkspaceSyncEndpoints).toHaveBeenCalledWith(
      'http://10.0.2.2:38641',
      expect.objectContaining({ allowWhileNotParticipating: true })
    );
  });

  it('ends quietly when this device is the only one in its group', async () => {
    const { tryForegroundAutoSync } = await import('./companionWorkspaceSyncFlow');
    syncPlatformMock.resolveReachableCompanionWorkspaceSyncEndpoints.mockImplementationOnce(
      async (...args: unknown[]) => {
        (args[1] as { onNoOtherMembers(): void }).onNoOtherMembers();
        return [];
      });
    const setError = vi.fn();

    await expect(tryForegroundAutoSync({
      cancelled: () => false,
      setError,
      setState: vi.fn(),
      setSyncProgress: vi.fn(),
      setStatus: vi.fn(),
      state: createSyncState(),
      triggerReason: 'manual'
    })).resolves.toBe('session-ended');
    expect(setError).not.toHaveBeenCalled();
  });
});

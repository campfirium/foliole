import type { NativeCompanionWorkspaceSyncState } from '../../lib/platform/nativeCompanionSyncContract';
import { isNativeCompanionNetworkRuntime } from '../shared/platform/companionWorkspaceRuntimeRepository';

export function resolveCompanionWorkspaceSyncEndpoint(state: NativeCompanionWorkspaceSyncState) {
  return state.endpoint_url ?? state.remembered_targets[0] ?? null;
}

/**
 * Where a sync round starts looking. A device that created its group has no saved address yet; native
 * discovery finds members by group, so the address is only a hint there and this one is never contacted.
 */
export function resolveCompanionSyncDiscoveryHint(state: NativeCompanionWorkspaceSyncState) {
  return resolveCompanionWorkspaceSyncEndpoint(state)
    ?? (isNativeCompanionNetworkRuntime() ? 'http://127.0.0.1:38641' : null);
}

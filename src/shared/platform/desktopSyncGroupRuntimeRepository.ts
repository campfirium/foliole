import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type {
  DesktopSyncGroupJoinRequestSummaryPayload,
  DesktopSyncGroupOverviewPayload
} from '../../../lib/platform/nativeCompanionSyncContract';
import type { SyncGroupDiscoverySnapshot } from '../../../lib/platform/syncGroupDiscoveryContract';
import type { SyncGroupJoinMode } from '../../../lib/platform/syncGroupJoinMode';
import { parseSyncGroupRemovingEntries } from '../../../lib/platform/syncGroupRemovalModel';
import type { WatchedFolderConflict } from '../../../lib/platform/watchedFolderConflictContract';
import { webDavRelayOverviewSchema, type WebDavAttachmentPolicy } from '../../../lib/platform/webDavRelayContract';
import { getStoredAppLocale } from '../localization/appLanguage';

import { normalizeJoinCandidates, normalizeJoinRequest } from './desktop/syncGroupJoinNormalization';
import { normalizeSyncGroup } from './desktop/syncGroupNormalization';
import { normalizeServerStatus } from './desktop/syncGroupServerNormalization';
import { getElectronAPI } from './electronApi';
import { getRuntimeInvoke } from './runtimeInvoke';

function normalizeJoinRequestSummary(value: unknown): DesktopSyncGroupJoinRequestSummaryPayload | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const required = ['device_name', 'expires_at', 'platform', 'request_id', 'requested_at'];
  if (required.some((key) => typeof raw[key] !== 'string') ||
      (raw.status !== 'accepted' && raw.status !== 'pending')) return null;
  return raw as unknown as DesktopSyncGroupJoinRequestSummaryPayload;
}

function normalizeOverview(value: unknown): DesktopSyncGroupOverviewPayload {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
  const current = raw.current_device && typeof raw.current_device === 'object'
    ? raw.current_device as Record<string, unknown> : null;
  const currentDevice = current && typeof current.device_name === 'string' && typeof current.platform === 'string'
    ? { device_name: current.device_name, platform: current.platform } : null;
  const relay = webDavRelayOverviewSchema.safeParse(raw.webdav_relay);
  return {
    ...(relay.success ? { webdav_relay: relay.data } : {}),
    discovery_error: raw.discovery_error === 'permission_required' || raw.discovery_error === 'unavailable'
      ? raw.discovery_error : null,
    host_platform: typeof raw.host_platform === 'string' ? raw.host_platform : null,
    current_device: currentDevice,
    watched_folder_conflicts: Array.isArray(raw.watched_folder_conflicts)
      ? raw.watched_folder_conflicts.filter((item): item is WatchedFolderConflict => Boolean(
        item && typeof item === 'object' && typeof item.conflict_key === 'string' &&
        typeof item.path === 'string' && Array.isArray(item.sources)
      )) : [],
    join_candidates: normalizeJoinCandidates(raw.join_candidates),
    join_request: normalizeJoinRequest(raw.join_request),
    join_requests: Array.isArray(raw.join_requests)
      ? raw.join_requests.map(normalizeJoinRequestSummary)
        .filter((item): item is DesktopSyncGroupJoinRequestSummaryPayload => item !== null) : [],
    server_status: normalizeServerStatus(raw.server_status),
    sync_group: normalizeSyncGroup(raw.sync_group),
    sync_enabled: raw.sync_enabled === true,
    sync_paused: raw.sync_paused === true,
    pending_backup_restore: typeof raw.pending_backup_restore === 'string' ? raw.pending_backup_restore : null,
    expired_member: raw.expired_member === true,
    replacing_from_phone: raw.replacing_from_phone === true,
    unsynced_items: Array.isArray(raw.unsynced_items)
      ? raw.unsynced_items as NonNullable<DesktopSyncGroupOverviewPayload['unsynced_items']> : [],
    participating: raw.participating === true,
    removing_devices: parseSyncGroupRemovingEntries(raw.removing_devices)
  };
}

type SyncGroupCommand =
  | typeof NATIVE_COMMANDS.loadSyncGroupOverview
  | typeof NATIVE_COMMANDS.saveWatchedFolderConflict
  | typeof NATIVE_COMMANDS.createSyncGroup
  | typeof NATIVE_COMMANDS.leaveSyncGroup
  | typeof NATIVE_COMMANDS.overwriteExpiredSyncGroupMember
  | typeof NATIVE_COMMANDS.removeSyncGroupDevice
  | typeof NATIVE_COMMANDS.requestSyncGroupJoin
  | typeof NATIVE_COMMANDS.completeSyncGroupJoin
  | typeof NATIVE_COMMANDS.enableCompanionSync
  | typeof NATIVE_COMMANDS.disableCompanionSync
  | typeof NATIVE_COMMANDS.pauseCompanionSync
  | typeof NATIVE_COMMANDS.resumeCompanionSync
  | typeof NATIVE_COMMANDS.syncCompanionNow
  | typeof NATIVE_COMMANDS.recoverSyncGroupDiscovery
  | typeof NATIVE_COMMANDS.acceptSyncGroupJoinRequest
  | typeof NATIVE_COMMANDS.rejectSyncGroupJoinRequest;

export async function invokeDesktopSyncGroupCommand(command: SyncGroupCommand, args?: Record<string, unknown>) {
  const runtimeInvoke = getRuntimeInvoke();
  return normalizeOverview(runtimeInvoke ? await runtimeInvoke(command, args) : null);
}

export function loadDesktopSyncGroupOverview() {
  return invokeDesktopSyncGroupCommand(NATIVE_COMMANDS.loadSyncGroupOverview);
}

export function saveDesktopWatchedFolderConflict(
  selections: Array<{ conflict_key: string; selected_binding_ids: string[] }>
) {
  return invokeDesktopSyncGroupCommand(NATIVE_COMMANDS.saveWatchedFolderConflict, {
    selections
  });
}

export function createDesktopSyncGroup() {
  return invokeDesktopSyncGroupCommand(NATIVE_COMMANDS.createSyncGroup);
}

export function leaveDesktopSyncGroup() {
  return invokeDesktopSyncGroupCommand(NATIVE_COMMANDS.leaveSyncGroup);
}

export function overwriteExpiredDesktopSyncGroupMember() {
  return invokeDesktopSyncGroupCommand(NATIVE_COMMANDS.overwriteExpiredSyncGroupMember);
}

export function removeDesktopSyncGroupDevice(deviceIdentityKey: string) {
  return invokeDesktopSyncGroupCommand(NATIVE_COMMANDS.removeSyncGroupDevice, {
    device_identity_key: deviceIdentityKey
  });
}

export function requestDesktopSyncGroupJoin(endpointUrl: string, mode: SyncGroupJoinMode) {
  return invokeDesktopSyncGroupCommand(NATIVE_COMMANDS.requestSyncGroupJoin,
    { endpoint_url: endpointUrl, locale: getStoredAppLocale(), mode });
}

export function completeDesktopSyncGroupJoin() {
  return invokeDesktopSyncGroupCommand(NATIVE_COMMANDS.completeSyncGroupJoin);
}

export function syncDesktopCompanionNow() {
  if (!getRuntimeInvoke()) return Promise.reject(new Error('sync_trigger_bridge_unavailable'));
  return invokeDesktopSyncGroupCommand(NATIVE_COMMANDS.syncCompanionNow);
}

export function recoverDesktopSyncGroupDiscovery() {
  return invokeDesktopSyncGroupCommand(NATIVE_COMMANDS.recoverSyncGroupDiscovery);
}

export async function openDesktopSyncGroupLocalNetworkSettings() {
  const invoke = getRuntimeInvoke();
  if (!invoke) throw new Error('local_network_settings_unavailable');
  await invoke(NATIVE_COMMANDS.openSyncGroupLocalNetworkSettings);
}

export function acceptDesktopSyncGroupJoinRequest(requestId: string) {
  return invokeDesktopSyncGroupCommand(NATIVE_COMMANDS.acceptSyncGroupJoinRequest, { request_id: requestId });
}

export function rejectDesktopSyncGroupJoinRequest(requestId: string) {
  return invokeDesktopSyncGroupCommand(NATIVE_COMMANDS.rejectSyncGroupJoinRequest, { request_id: requestId });
}

export function discoverDesktopSyncGroups() {
  const invoke = getRuntimeInvoke();
  if (!invoke) return Promise.resolve({ candidates: [], change: 'failed', error_code: 'bridge_incompatible',
    status: 'incompatible' } satisfies SyncGroupDiscoverySnapshot);
  return invoke(NATIVE_COMMANDS.discoverSyncGroups);
}

export function stopDiscoveringDesktopSyncGroups() {
  const invoke = getRuntimeInvoke();
  if (!invoke) return Promise.resolve({ candidates: [], change: 'stopped', error_code: null,
    status: 'stopped' } satisfies SyncGroupDiscoverySnapshot);
  return invoke(NATIVE_COMMANDS.stopDiscoverSyncGroups);
}

export function onDesktopSyncGroupJoinRequestsChanged(handler: () => void) {
  return getElectronAPI()?.onSyncGroupJoinRequestsChanged?.(handler) ?? null;
}

export function onDesktopSyncGroupOverviewChanged(handler: () => void) {
  return getElectronAPI()?.onSyncGroupOverviewChanged?.(handler) ?? null;
}

export function onDesktopSyncGroupDiscoveryChanged(handler: (payload: SyncGroupDiscoverySnapshot) => void) {
  return getElectronAPI()?.onSyncGroupDiscoveryChanged?.(handler) ?? null;
}

export async function openDesktopWebDavRelayLog() {
  const invoke = getRuntimeInvoke();
  if (!invoke) throw new Error('webdav_log_unavailable');
  return invoke(NATIVE_COMMANDS.openWebDavRelayLog);
}

export function loadDesktopWebDavRelayDirectory(groupId: string) {
  return getRuntimeInvoke()?.(NATIVE_COMMANDS.loadWebDavRelayDirectory, { group_id: groupId });
}

export function loadDesktopWebDavSetupDraft(groupId: string) {
  return getRuntimeInvoke()?.(NATIVE_COMMANDS.loadWebDavSetupDraft, { group_id: groupId });
}

export function saveDesktopWebDavSetupDraft(groupId: string,
  draft: { address: string; folder: string; username: string; password?: string }) {
  return getRuntimeInvoke()?.(NATIVE_COMMANDS.saveWebDavSetupDraft, { group_id: groupId, draft });
}

export function saveDesktopWebDavRelayDirectory(groupId: string, directory: string) {
  return getRuntimeInvoke()?.(NATIVE_COMMANDS.saveWebDavRelayDirectory, { group_id: groupId, directory_url: directory });
}

export function saveDesktopWebDavRelayCredentials(groupId: string, directory: string, username: string, password: string, newFolderName?: string, useSetupPassword?: true) {
  return getRuntimeInvoke()?.(NATIVE_COMMANDS.saveWebDavRelayDirectory, {
    group_id: groupId, directory_url: directory, credentials: { username, password },
    ...(useSetupPassword ? { use_setup_password: true as const } : {}),
    ...(newFolderName === undefined ? {} : { new_folder_name: newFolderName })
  });
}

export function enableDesktopWebDavRelay(groupId: string, deviceId: string, authenticated?: true, verifyDevice?: true) {
  return getRuntimeInvoke()?.(NATIVE_COMMANDS.enableWebDavRelay, {
    group_id: groupId, device_id: deviceId, ...(authenticated ? { authenticated } : {}), ...(verifyDevice ? { verify_device: true } : {})
  });
}

export function confirmDesktopWebDavCredentialDelivery(groupId: string, id: string, fingerprint: string | undefined,
  username: string, password: string) {
  return getRuntimeInvoke()?.(NATIVE_COMMANDS.confirmWebDavCredentialDelivery, {
    group_id: groupId, id, fingerprint, username, password
  });
}

export function saveDesktopWebDavAttachmentPolicy(groupId: string, policy: WebDavAttachmentPolicy) {
  return getRuntimeInvoke()?.(NATIVE_COMMANDS.saveWebDavAttachmentPolicy, { group_id: groupId, policy });
}

import { app } from 'electron';

import { loadSyncUnsyncedView } from '../../lib/core/sync/syncUnsyncedView.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { resolveLocalSyncGroupDevice } from '../../lib/platform/syncGroupContract.js';
import { resolveFolioleAppVersion } from '../appVersion.js';
import { loadBackupRestorePendingSync } from '../database/backupRestorePendingSync.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadDesktopLocalSyncGroupMemberExpired } from '../database/syncGroupCoverageDesktop.js';
import {
  initiateDesktopSyncGroupDeviceRemoval
} from '../database/syncGroupMemberStateStore.js';
import { loadDesktopSyncGroupRemovalPresentation } from '../database/syncGroupPendingRemovalReads.js';
import {
  createDesktopSyncGroup,
  leaveDesktopSyncGroupDevice,
  loadDesktopSyncGroup,
  newSyncGroupId
} from '../database/syncGroupStore.js';
import {
  loadPendingWatchedFolderConflicts,
  saveWatchedFolderConflictDecision
} from '../database/watchedFolderConflictDecisions.js';
import { loadDesktopDeviceIdentity } from '../deviceAnchorStore.js';
import { refreshKeepImportMonitorFromSettings } from '../import/keepImportMonitor.js';
import { getMainWindow } from '../mainWindowRegistry.js';
import { buildDesktopSyncDiagnostics } from '../sync/buildDesktopSyncDiagnostics.js';
import { resolveDesktopHostName, resolveDesktopPlatformLabel } from '../sync/companionLanPayloads.js';
import {
  activateDesktopCompanionSync,
  disableDesktopCompanionSync,
  enableDesktopCompanionSync,
  pauseDesktopCompanionSync,
  resumeDesktopCompanionSync
} from '../sync/desktopCompanionSyncParticipation.js';
import { loadDesktopCompanionSyncParticipation } from '../sync/desktopCompanionSyncPreference.js';
import { isDesktopReplacingFromPhone } from '../sync/desktopPhoneAdoptionResume.js';
import {
  recoverDesktopSyncGroupDiscovery,
  resumeDesktopSyncAfterWatchedDecision,
  runDesktopManualSyncWithDiscovery
} from '../sync/desktopSyncGroupAutoSync.js';
import { DesktopSyncGroupDiscoverySession } from '../sync/desktopSyncGroupDiscoverySession.js';
import { loadDesktopSyncGroupDiscoveryError } from '../sync/desktopSyncGroupDiscoveryStatus.js';
import { beginDesktopExpiredMemberOverwrite } from '../sync/desktopSyncGroupExpiredOverwrite.js';
import { completeDesktopSyncGroupJoin, requestDesktopSyncGroupJoin } from '../sync/desktopSyncGroupJoin.js';
import { loadDesktopSyncGroupJoinProvider } from '../sync/desktopSyncGroupJoinProvider.js';
import { readDesktopReadwiseRekeyTable } from '../sync/desktopSyncGroupJoinReadwise.js';
import { readDesktopRestoreBaselineNotice } from '../sync/desktopSyncGroupJoinRestoreBaseline.js';
import { loadDesktopSyncGroupJoinState, saveDesktopSyncGroupCandidates } from '../sync/desktopSyncGroupJoinState.js';
import {
  exchangeAllDesktopSyncGroupMemberStates,
  publishWatchedFolderGroupMemberState,
  publishDesktopSyncGroupDeparture
} from '../sync/desktopSyncGroupMemberStateSession.js';
import { notifyDesktopSyncGroupOverviewChanged } from '../sync/desktopSyncGroupOverviewNotifier.js';
import { removeDesktopSyncGroupRoute } from '../sync/desktopSyncGroupRoutes.js';
import { canQueueDesktopWebDavRotation, desktopWebDavCredentialDeliveryStatus } from '../sync/desktopWebDavCredentialDelivery.js';
import { desktopWebDavRelayOverview } from '../sync/desktopWebDavRelaySettings.js';
import { loadDesktopWebDavRelayStatus } from '../sync/desktopWebDavRelayStatus.js';
import { loadDesktopWebDavUsage } from '../sync/desktopWebDavUsage.js';
import { getLanWorkspaceSyncServerStatus, stopLanWorkspaceSyncServer } from '../sync/lanWorkspaceSyncServer.js';
import { ensureWindowsSyncNetworkPermission } from '../sync/windowsSyncNetworkPermission.js';

import { asString } from './commandParsers.js';
import {
  IPC_SYNC_GROUP_DISCOVERY_CHANGED_CHANNEL,
  IPC_SYNC_GROUP_JOIN_REQUESTS_CHANGED_CHANNEL
} from './contracts.js';
import { handleWebDavSyncCommand } from './webDavSyncCommands.js';

const discovery = new DesktopSyncGroupDiscoverySession((snapshot) => {
  saveDesktopSyncGroupCandidates(snapshot.candidates);
  getMainWindow()?.webContents.send(IPC_SYNC_GROUP_DISCOVERY_CHANGED_CHANNEL, snapshot);
});

const COMMANDS = new Set<string>([
  NATIVE_COMMANDS.loadSyncGroupOverview, NATIVE_COMMANDS.loadDesktopSyncDiagnostics, NATIVE_COMMANDS.createSyncGroup,
  NATIVE_COMMANDS.saveWatchedFolderConflict,
  NATIVE_COMMANDS.leaveSyncGroup, NATIVE_COMMANDS.removeSyncGroupDevice, NATIVE_COMMANDS.overwriteExpiredSyncGroupMember,
  NATIVE_COMMANDS.discoverSyncGroups,
  NATIVE_COMMANDS.stopDiscoverSyncGroups, NATIVE_COMMANDS.requestSyncGroupJoin,
  NATIVE_COMMANDS.recoverSyncGroupDiscovery,
  NATIVE_COMMANDS.completeSyncGroupJoin, NATIVE_COMMANDS.enableCompanionSync,
  NATIVE_COMMANDS.disableCompanionSync, NATIVE_COMMANDS.pauseCompanionSync,
  NATIVE_COMMANDS.resumeCompanionSync, NATIVE_COMMANDS.syncCompanionNow,
  NATIVE_COMMANDS.acceptSyncGroupJoinRequest, NATIVE_COMMANDS.rejectSyncGroupJoinRequest
]);

function runtimeIdentity() {
  const group = loadDesktopSyncGroup();
  const local = group ? resolveLocalSyncGroupDevice(group) : null;
  return { appVersion: resolveFolioleAppVersion(app), deviceId: local?.device_identity_key ?? 'unavailable' };
}

async function overview() {
  const group = loadDesktopSyncGroup();
  const presentation = group ? loadDesktopSyncGroupRemovalPresentation(group.group_id)
    : { device_display_names: {}, removing_devices: [] };
  const local = group ? resolveLocalSyncGroupDevice(group) : null;
  const join = loadDesktopSyncGroupJoinState();
  return {
    discovery_error: loadDesktopSyncGroupDiscoveryError(),
    host_platform: resolveDesktopPlatformLabel(),
    current_device: local ? { device_name: local.device_name, platform: local.platform } : null,
    watched_folder_conflicts: group ? loadPendingWatchedFolderConflicts() : [],
    join_candidates: join.candidates,
    join_request: join.pending?.request ?? null,
    join_requests: loadDesktopSyncGroupJoinProvider()?.pending() ?? [],
    server_status: getLanWorkspaceSyncServerStatus(),
    sync_group: group ? { ...group, device_display_names: presentation.device_display_names } : null,
    pending_backup_restore: loadBackupRestorePendingSync()?.restoreId ?? null,
    ...(group && process.platform === 'darwin' ? { webdav_relay: { ...desktopWebDavRelayOverview(group.group_id),
      credential_delivery: desktopWebDavCredentialDeliveryStatus(group.group_id),
      credential_offline_rotation_available: canQueueDesktopWebDavRotation(group.group_id),
      ...await loadDesktopWebDavRelayStatus(), usage: await loadDesktopWebDavUsage() } } : {}),
    expired_member: group ? loadDesktopLocalSyncGroupMemberExpired(group.group_id) : false,
    replacing_from_phone: group ? await isDesktopReplacingFromPhone(group.group_id) : false,
    unsynced_items: group ? await loadSyncUnsyncedView(createBetterSqliteDbPort(openDatabaseConnection().sqlite)) : [],
    removing_devices: presentation.removing_devices,
    ...loadDesktopCompanionSyncParticipation()
  };
}

/** An expired member first switches to overwriting itself from a current peer, then syncs as usual. */
async function syncNow(overwriteExpired: boolean) {
  if (overwriteExpired) await beginDesktopExpiredMemberOverwrite();
  await runDesktopManualSyncWithDiscovery();
  return runWithDatabaseConnectionOwner(() => overview());
}

async function createGroup() {
  const identity = await runWithDatabaseConnectionOwner(prepareGroup);
  await activateDesktopCompanionSync(identity);
  return runWithDatabaseConnectionOwner(overview);
}

async function prepareGroup() {
  const connection = openDatabaseConnection();
  const groupId = newSyncGroupId();
  const { identity } = await loadDesktopDeviceIdentity({ groupId, libraryPath: connection.dbPath });
  createDesktopSyncGroup({
    device: identity,
    deviceName: resolveDesktopHostName(),
    platform: resolveDesktopPlatformLabel()
  });
  return runtimeIdentity();
}

async function leaveGroup() {
  const group = loadDesktopSyncGroup();
  try {
    if (group) {
      leaveDesktopSyncGroupDevice(group.local_device_identity_key);
      await publishDesktopSyncGroupDeparture(group.group_id, group.local_device_identity_key);
    }
  } finally {
    await stopLanWorkspaceSyncServer();
  }
  return runWithDatabaseConnectionOwner(overview);
}

async function removeGroupDevice(args: Record<string, unknown>) {
  const deviceId = asString(args.device_identity_key, 'device_identity_key');
  await runWithDatabaseConnectionOwner(() => {
    initiateDesktopSyncGroupDeviceRemoval(deviceId);
    removeDesktopSyncGroupRoute(deviceId);
  });
  await exchangeAllDesktopSyncGroupMemberStates();
  return runWithDatabaseConnectionOwner(() => overview());
}

async function mutateJoinRequest(command: string, args: Record<string, unknown>) {
  const provider = loadDesktopSyncGroupJoinProvider();
  if (!provider) throw new Error('sync_group_not_available');
  const requestId = asString(args.request_id, 'request_id');
  if (command === NATIVE_COMMANDS.acceptSyncGroupJoinRequest) {
    await provider.accept(requestId, undefined, await readDesktopReadwiseRekeyTable(),
      await readDesktopRestoreBaselineNotice());
    setImmediate(() => { void exchangeAllDesktopSyncGroupMemberStates(); });
  }
  else provider.reject(requestId);
  return overview();
}

async function handleOwned(command: string, args: Record<string, unknown>) {
  if (command === NATIVE_COMMANDS.loadSyncGroupOverview) return overview();
  if (command === NATIVE_COMMANDS.saveWatchedFolderConflict) {
    if (!Array.isArray(args.selections) || !args.selections.length ||
        args.selections.some((item) => !item || typeof item !== 'object' ||
          typeof item.conflict_key !== 'string' || !Array.isArray(item.selected_binding_ids) ||
          item.selected_binding_ids.some((id: unknown) => typeof id !== 'string'))) {
      throw new Error('watched_conflict_selection_invalid');
    }
    await runWithDatabaseConnectionOwner(() => openDatabaseConnection().driver.transaction(() => {
      for (const item of args.selections as Array<{
        conflict_key: string; selected_binding_ids: string[]
      }>) saveWatchedFolderConflictDecision(item.conflict_key, item.selected_binding_ids);
    }));
    notifyDesktopSyncGroupOverviewChanged();
    await publishWatchedFolderGroupMemberState();
    await refreshKeepImportMonitorFromSettings();
    void resumeDesktopSyncAfterWatchedDecision().catch((error) => {
      console.info('[sync-group] watched decision sync paused', error);
    });
    return runWithDatabaseConnectionOwner(() => overview());
  }
  if (command === NATIVE_COMMANDS.createSyncGroup) return createGroup();
  if (command === NATIVE_COMMANDS.leaveSyncGroup) return leaveGroup();
  if (command === NATIVE_COMMANDS.removeSyncGroupDevice) return removeGroupDevice(args);
  if (command === NATIVE_COMMANDS.discoverSyncGroups) return discovery.start();
  if (command === NATIVE_COMMANDS.recoverSyncGroupDiscovery) {
    recoverDesktopSyncGroupDiscovery();
    return overview();
  }
  if (command === NATIVE_COMMANDS.stopDiscoverSyncGroups) return discovery.stop();
  if (command === NATIVE_COMMANDS.requestSyncGroupJoin) {
    if (loadBackupRestorePendingSync()) throw new Error('backup_restore_sync_confirmation_required');
    await requestDesktopSyncGroupJoin(asString(args.endpoint_url, 'endpoint_url'), args.mode,
      asString(args.locale, 'locale'));
    return overview();
  }
  if (command === NATIVE_COMMANDS.completeSyncGroupJoin) {
    if (await runWithDatabaseConnectionOwner(() => loadBackupRestorePendingSync())) {
      throw new Error('backup_restore_sync_confirmation_required');
    }
    await completeDesktopSyncGroupJoin({
      onMembershipCommitted: async () => {
        getMainWindow()?.webContents.send(IPC_SYNC_GROUP_JOIN_REQUESTS_CHANGED_CHANNEL);
        await activateDesktopCompanionSync(await runWithDatabaseConnectionOwner(runtimeIdentity));
      }
    });
    return runWithDatabaseConnectionOwner(() => overview());
  }
  if (command === NATIVE_COMMANDS.enableCompanionSync) await enableDesktopCompanionSync(await runWithDatabaseConnectionOwner(runtimeIdentity));
  else if (command === NATIVE_COMMANDS.disableCompanionSync) await disableDesktopCompanionSync();
  else if (command === NATIVE_COMMANDS.pauseCompanionSync) await pauseDesktopCompanionSync();
  else if (command === NATIVE_COMMANDS.resumeCompanionSync) await resumeDesktopCompanionSync(await runWithDatabaseConnectionOwner(runtimeIdentity),
      typeof args.confirmed_restore_id === 'string' ? args.confirmed_restore_id : undefined);
  else if (command === NATIVE_COMMANDS.syncCompanionNow || command === NATIVE_COMMANDS.overwriteExpiredSyncGroupMember) {
    return syncNow(command === NATIVE_COMMANDS.overwriteExpiredSyncGroupMember);
  }
  else return mutateJoinRequest(command, args);
  return runWithDatabaseConnectionOwner(overview);
}

export function handleSyncGroupCommand(command: string, args: Record<string, unknown>) {
  const webdav = handleWebDavSyncCommand(command, args);
  if (webdav !== undefined) return webdav;
  if (!COMMANDS.has(command)) return undefined;
  if (command === NATIVE_COMMANDS.loadDesktopSyncDiagnostics) return runWithDatabaseConnectionOwner(async () =>
    buildDesktopSyncDiagnostics(await overview(), resolveFolioleAppVersion(app)));
  if (([NATIVE_COMMANDS.enableCompanionSync, NATIVE_COMMANDS.resumeCompanionSync,
    NATIVE_COMMANDS.createSyncGroup, NATIVE_COMMANDS.completeSyncGroupJoin] as string[]).includes(command)) {
    return ensureWindowsSyncNetworkPermission().then((allowed) => {
      if (!allowed) return runWithDatabaseConnectionOwner(() => overview());
      return handleOwned(command, args);
    });
  }
  if (command === NATIVE_COMMANDS.completeSyncGroupJoin || command === NATIVE_COMMANDS.syncCompanionNow ||
      command === NATIVE_COMMANDS.overwriteExpiredSyncGroupMember ||
      command === NATIVE_COMMANDS.disableCompanionSync || command === NATIVE_COMMANDS.pauseCompanionSync ||
      command === NATIVE_COMMANDS.removeSyncGroupDevice ||
      command === NATIVE_COMMANDS.saveWatchedFolderConflict) {
    return handleOwned(command, args);
  }
  return runWithDatabaseConnectionOwner(() => handleOwned(command, args));
}

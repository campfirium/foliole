import { randomUUID } from 'node:crypto';

import { isDesktopSyncGroupPlatform } from '../../lib/platform/syncGroupPlatform.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { claimReadwiseOutsideGroup, loadReadwiseHostAssignment } from '../database/readwiseHostAssignment.js';
import { loadReadwiseOwnerGuard, saveReadwiseOwnerGuard } from '../database/readwiseOwnerGuard.js';
import { loadReadwiseCompletionId, loadReadwiseSourceModeState } from '../database/readwiseSourceMode.js';
import { saveJsonSetting } from '../database/settingsStore.js';
import { isAwaitingMergedGroupSettings } from '../database/syncGroupMergeState.js';
import { loadDesktopSyncGroup } from '../database/syncGroupStore.js';

import { loadDesktopSyncGroupMemberEndpoints } from './desktopSyncGroupMemberStateSession.js';
import { loadReadwiseHandoffIntent, saveReadwiseHandoffIntent,
  type ReadwiseHandoffIntent } from './readwiseHandoffIntent.js';
import { bindReadwiseHandoffLibrary, type ReadwiseHandoffLibrary } from './readwiseHandoffLibrary.js';
import { recordReadwiseHandoffWait } from './readwiseHandoffWait.js';
import { resumeReadwiseExecutionAfterActivation, type ReadwiseStopRequest } from './readwiseOwnerStop.js';
import { waitForReadwiseStop } from './readwiseStopConfirmation.js';

let activeHandoff: { intent: ReadwiseHandoffIntent;
  promise: Promise<ReturnType<typeof loadReadwiseHostAssignment>> } | null = null;

function resumePreparedActivation(intent: ReadwiseHandoffIntent) {
  const current = snapshot();
  if (!current.group || current.group.group_id !== intent.groupId ||
      current.group.local_device_identity_key !== intent.targetId ||
      current.assignment.active_owner_epoch !== intent.epoch) return null;
  const localId = current.group.local_device_identity_key;
  const guard = loadReadwiseOwnerGuard(current.group.group_id);
  if (!guard || guard.state !== 'active' || guard.ownerId !== localId ||
      guard.epoch !== current.assignment.active_owner_epoch + 1) return null;
  const selectionSource = loadReadwiseHandoffIntent(current.group.group_id)?.selectionSource ?? 'chosen';
  saveJsonSetting('readwise_active_host', { device_identity_key: localId,
    epoch: guard.epoch, host_name: current.assignment.current_host_name,
    selection_source: selectionSource });
  resumeReadwiseExecutionAfterActivation();
  return loadReadwiseHostAssignment();
}

function stopTargets(groupId: string, localId: string, ownerId: string | null) {
  const group = loadDesktopSyncGroup();
  if (!group || group.group_id !== groupId) throw new Error('readwise_group_changed');
  const desktopIds = group.devices.filter((device) => device.state === 'active' &&
    isDesktopSyncGroupPlatform(device.platform)).map((device) => device.device_identity_key);
  if (!desktopIds.includes(localId)) throw new Error('readwise_local_member_inactive');
  const previousOwner = ownerId ? openDatabaseConnection().driver.queryOne<{ state: string }>(
    'SELECT state FROM sync_group_devices WHERE group_id = ? AND device_identity_key = ?',
    [groupId, ownerId]) : null;
  if (previousOwner?.state === 'left') return [];
  if (ownerId && ownerId !== localId) return [ownerId];
  if (ownerId === localId) return [localId];
  return desktopIds.sort();
}

/** After joining by merge, the group may already have an import computer that this one has not heard of. */
function assertGroupSettingsArrived(groupId: string) {
  if (isAwaitingMergedGroupSettings(openDatabaseConnection().driver, groupId)) {
    throw new Error('readwise_group_setup_settling');
  }
}

function snapshot() {
  const group = loadDesktopSyncGroup();
  const assignment = loadReadwiseHostAssignment();
  const dbPath = openDatabaseConnection().dbPath;
  if (!group) return { assignment, completionId: null, dbPath, group: null };
  if (loadReadwiseSourceModeState().conflictReasons.length) {
    throw new Error('readwise_local_connection_unavailable');
  }
  return { assignment, completionId: loadReadwiseCompletionId(), dbPath, group };
}

function currentIntent(): ReadwiseHandoffIntent | null {
  const group = loadDesktopSyncGroup();
  return group ? loadReadwiseHandoffIntent(group.group_id) : null;
}

function pendingResult(error: unknown) {
  return error instanceof Error && ['readwise_member_unreachable',
    'readwise_settings_behind', 'readwise_stop_pending_retry'].includes(error.message);
}

function isSettingsBehind(error: unknown) {
  return error instanceof Error && error.message === 'readwise_settings_behind';
}

function sameIntent(left: ReadwiseHandoffIntent, right: ReadwiseHandoffIntent) {
  return left.dbPath === right.dbPath && left.groupId === right.groupId &&
    left.ownerId === right.ownerId && left.epoch === right.epoch &&
    left.targetId === right.targetId && left.selectionSource === right.selectionSource &&
    left.forceCurrent === right.forceCurrent;
}

async function runHandoff(intent: ReadwiseHandoffIntent, library: ReadwiseHandoffLibrary) {
  const clearIntent = () => runWithDatabaseConnectionOwner(() => {
    if (library.isCurrent()) saveReadwiseHandoffIntent(null, intent.groupId);
    recordReadwiseHandoffWait(intent, null);
  });
  try {
    const result = await performHandoff(intent, library);
    await clearIntent();
    return result;
  } catch (error) {
    if (!pendingResult(error)) {
      await clearIntent();
      throw error;
    }
    recordReadwiseHandoffWait(intent, isSettingsBehind(error) ? 'settings' : 'device');
    return library.run(loadReadwiseHostAssignment);
  }
}

function singleFlight(intent: ReadwiseHandoffIntent, library: ReadwiseHandoffLibrary) {
  if (activeHandoff) {
    if (!sameIntent(activeHandoff.intent, intent)) {
      throw new Error('readwise_handoff_in_progress');
    }
    return activeHandoff.promise;
  }
  const promise = runHandoff(intent, library).finally(() => { activeHandoff = null; });
  activeHandoff = { intent, promise };
  return promise;
}

export async function activateReadwiseWithHandoff(options: {
  assertCurrent?: () => void; forceCurrent?: boolean; selectionSource?: 'automatic' | 'chosen'
} = {}) {
  const { initial, library } = await runWithDatabaseConnectionOwner(() => {
    options.assertCurrent?.();
    return { initial: snapshot(), library: bindReadwiseHandoffLibrary() };
  });
  if (!initial.group) return library.run(claimReadwiseOutsideGroup);
  if (initial.assignment.is_active && !options.forceCurrent) return initial.assignment;
  await library.run(() => assertGroupSettingsArrived(initial.group.group_id));
  const intent: ReadwiseHandoffIntent = { dbPath: initial.dbPath,
    groupId: initial.group.group_id,
    ownerId: initial.assignment.active_device_identity_key,
    epoch: initial.assignment.active_owner_epoch,
    targetId: initial.group.local_device_identity_key,
    selectionSource: options.selectionSource ?? 'chosen', forceCurrent: options.forceCurrent ?? false };
  if (activeHandoff && !sameIntent(activeHandoff.intent, intent)) {
    throw new Error('readwise_handoff_in_progress');
  }
  await library.run(() => saveReadwiseHandoffIntent(intent, intent.groupId));
  return singleFlight(intent, library);
}

export async function continuePendingReadwiseHandoff() {
  const { intent, library } = await runWithDatabaseConnectionOwner(() => ({
    intent: currentIntent(), library: bindReadwiseHandoffLibrary()
  }));
  if (!intent) return null;
  return singleFlight(intent, library);
}

async function performHandoff(intent: ReadwiseHandoffIntent, library: ReadwiseHandoffLibrary) {
  const resumed = await library.run(() => resumePreparedActivation(intent));
  if (resumed) return resumed;
  const initial = await library.run(snapshot);
  if (!initial.group || (initial.assignment.is_active && !intent.forceCurrent)) return initial.assignment;
  const localId = initial.group.local_device_identity_key;
  const groupId = initial.group.group_id;
  const ownerId = initial.assignment.active_device_identity_key;
  if (intent.dbPath !== initial.dbPath || intent.groupId !== groupId ||
      intent.targetId !== localId ||
      intent.ownerId !== ownerId || intent.epoch !== initial.assignment.active_owner_epoch) throw new Error('readwise_handoff_state_changed');
  if (initial.assignment.activation_blocked_reason === 'handoff-in-progress') {
    const guard = await library.run(() => loadReadwiseOwnerGuard(groupId));
    if (ownerId !== localId || guard?.state !== 'relinquished' ||
        guard.targetId !== localId || guard.epoch !== initial.assignment.active_owner_epoch) {
      throw new Error('readwise_handoff_in_progress');
    }
  }
  const { targets, endpoints } = await library.run(() => ({
    targets: stopTargets(groupId, localId, ownerId),
    endpoints: new Map(loadDesktopSyncGroupMemberEndpoints(groupId).map((peer) => [peer.peer_device_id, peer]))
  }));
  const request: ReadwiseStopRequest = { epoch: initial.assignment.active_owner_epoch,
    groupId, completionId: initial.completionId, ownerId,
    requestId: randomUUID(), targetId: localId };
  for (const deviceId of targets) {
    const peer = deviceId === localId ? null : endpoints.get(deviceId);
    if (deviceId !== localId && !peer) throw new Error('readwise_member_unreachable');
    await waitForReadwiseStop(deviceId, peer ?? null, request, library);
  }
  return library.run(() => {
    const current = snapshot();
    if (!current.group || current.group.group_id !== groupId || current.completionId !== request.completionId ||
        current.group.local_device_identity_key !== localId ||
        current.assignment.active_device_identity_key !== ownerId ||
        current.assignment.active_owner_epoch !== request.epoch) throw new Error('readwise_handoff_state_changed');
    if (!targets.length && stopTargets(groupId, localId, ownerId).length) {
      throw new Error('readwise_handoff_state_changed');
    }
    const nextEpoch = request.epoch + 1;
    saveReadwiseOwnerGuard({ epoch: nextEpoch, groupId,
      ownerId: localId, state: 'active', targetId: null });
    saveJsonSetting('readwise_active_host', { device_identity_key: localId,
      epoch: nextEpoch, host_name: current.assignment.current_host_name,
      selection_source: intent.selectionSource ?? 'chosen' });
    resumeReadwiseExecutionAfterActivation();
    return loadReadwiseHostAssignment();
  });
}

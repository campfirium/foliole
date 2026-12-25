import { resolveRegisteredAppLocale } from '../../lib/core/localization/appLocaleRegistry.js';
import { loadSyncGroupLocalAdoption } from '../../lib/core/sync/syncGroupLocalAdoption.js';
import { loadPeerSyncUnsyncedItems } from '../../lib/core/sync/syncUnsyncedItems.js';
import {
  parseSyncGroupJoinGroupInfo,
  SYNC_GROUP_JOIN_CONTRACT_VERSION,
  type SyncGroupJoinAcceptance
} from '../../lib/platform/syncGroupJoinContract.js';
import { parseSyncGroupJoinMode } from '../../lib/platform/syncGroupJoinMode.js';
import { verifySyncGroupJoinProvider } from '../../lib/platform/syncGroupJoinProviderDevice.js';
import { isMobileSyncPlatform } from '../../lib/platform/syncSchedulingPlatform.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadDesktopSyncGroup } from '../database/syncGroupStore.js';
import { loadDesktopDeviceIdentity } from '../deviceAnchorStore.js';
import { resolveRuntimeSystemAppLocale } from '../runtimeSystemLanguage.js';

import { resolveDesktopHostName, resolveDesktopPlatformLabel } from './companionLanPayloads.js';
import { runDesktopSyncCoordinator } from './desktopSyncCoordinator.js';
import { requestJson } from './desktopSyncGroupHttp.js';
import { commitDesktopSyncGroupJoin } from './desktopSyncGroupJoinCommit.js';
import {
  createDesktopSyncGroupJoinKey,
  decryptDesktopSyncGroupJoinInfo
} from './desktopSyncGroupJoinCrypto.js';
import { applyDesktopReadwiseRekey } from './desktopSyncGroupJoinReadwise.js';
import { decryptDesktopRestoreBaseline } from './desktopSyncGroupJoinRestoreBaseline.js';
import {
  loadDesktopSyncGroupJoinState,
  saveDesktopSyncGroupPendingJoin
} from './desktopSyncGroupJoinState.js';
import { exchangeDesktopSyncGroupMemberState } from './desktopSyncGroupMemberState.js';
import { notifyDesktopSyncGroupOverviewChanged } from './desktopSyncGroupOverviewNotifier.js';
import { loadDesktopSyncGroupRoutes } from './desktopSyncGroupRoutes.js';
import {
  saveDesktopSyncGroupRoute, type DesktopSyncGroupPeer
} from './desktopSyncGroupRoutes.js';
import { preserveDesktopLibraryBeforeJoin } from './preserveDesktopGroupRestore.js';

let joinCompletionInFlight: Promise<ReturnType<typeof loadDesktopSyncGroup>> | null = null;

type CompleteDesktopSyncGroupJoinOptions = {
  onMembershipCommitted?(): void | Promise<void>;
};

export async function requestDesktopSyncGroupJoin(endpointUrl: string, modeValue: unknown, uiLanguage: string) {
  const mode = parseSyncGroupJoinMode(modeValue);
  const state = loadDesktopSyncGroupJoinState();
  const candidate = state.candidates.find((item) => item.endpoint_url === endpointUrl);
  if (!candidate) throw new Error('sync_group_candidate_not_found');
  if (loadDesktopSyncGroup()) throw new Error('sync_group_identity_mismatch');
  const connection = openDatabaseConnection();
  const [{ identity }, key] = await Promise.all([
    loadDesktopDeviceIdentity({ groupId: candidate.group_id, libraryPath: connection.dbPath }),
    createDesktopSyncGroupJoinKey()
  ]);
  const payload = await requestJson(`${endpointUrl}/sync-group/join-requests`, {
    body: JSON.stringify({
      contract_version: SYNC_GROUP_JOIN_CONTRACT_VERSION,
      device: {
        canonical_library_path: identity.canonical_library_path,
        device_anchor: identity.device_anchor,
        device_name: resolveDesktopHostName(),
        path_flavor: process.platform === 'win32' ? 'windows' : 'posix',
        platform: resolveDesktopPlatformLabel()
      },
      ephemeral_public_key: key.publicKey,
      group_id: candidate.group_id,
    }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST'
  });
  saveDesktopSyncGroupPendingJoin({
    candidate,
    key,
    locale: resolveRegisteredAppLocale(uiLanguage) ?? resolveRuntimeSystemAppLocale(),
    mode,
    request: {
      endpoint_url: endpointUrl,
      expires_at: requiredText(payload.expires_at, 'sync_group_join_response_invalid'),
      group_id: candidate.group_id,
      request_id: requiredText(payload.request_id, 'sync_group_join_response_invalid'),
      status: 'pending'
    }
  });
}

export async function completeDesktopSyncGroupJoin(options: CompleteDesktopSyncGroupJoinOptions = {}) {
  if (joinCompletionInFlight) return await joinCompletionInFlight;
  const work = completeDesktopSyncGroupJoinOnce(options).finally(() => {
    if (joinCompletionInFlight === work) joinCompletionInFlight = null;
  });
  joinCompletionInFlight = work;
  return await work;
}

async function loadJoinCompletionState() {
  return runWithDatabaseConnectionOwner(async () => {
    const pending = loadDesktopSyncGroupJoinState().pending;
    if (pending) return { pending };
    const adoption = await loadSyncGroupLocalAdoption(createBetterSqliteDbPort(openDatabaseConnection().sqlite));
    return { pending: null, adoption, group: loadDesktopSyncGroup() };
  });
}

async function completeDesktopSyncGroupJoinOnce(options: CompleteDesktopSyncGroupJoinOptions) {
  const state = await loadJoinCompletionState();
  const { pending } = state;
  if (!pending) return resumeDesktopSyncGroupJoin(state, options);
  if (Date.now() >= new Date(pending.request.expires_at).getTime()) {
    saveDesktopSyncGroupPendingJoin(null);
    throw new Error('sync_group_join_request_expired');
  }
  const payload = await requestJson(`${pending.candidate.endpoint_url}/sync-group/join-acceptance`, {
    body: JSON.stringify({ request_id: pending.request.request_id }),
    headers: { 'Content-Type': 'application/json' }, method: 'POST'
  });
  const acceptance = parseAcceptance(payload, pending.request.request_id);
  const plaintext = await decryptDesktopSyncGroupJoinInfo(
    pending.key.privateKey, acceptance.encrypted_group_info
  );
  const groupInfo = parseSyncGroupJoinGroupInfo(JSON.parse(plaintext));
  if (groupInfo.group_id !== pending.candidate.group_id) throw new Error('sync_group_identity_mismatch');
  // Before anything touches the library: a provider other than the discovered one is refused.
  verifySyncGroupJoinProvider(groupInfo, pending.candidate.provider_device_id);
  let keepOwnReadwiseSetup = false;
  const restoreBaseline = await decryptDesktopRestoreBaseline(pending.key.privateKey, acceptance);
  // Both modes change this library for good. Before anything touches it: a failed backup leaves the join pending.
  if (pending.mode !== 'overwrite') {
    if (!pending.libraryPreserved) await preserveDesktopLibraryBeforeJoin();
    pending.libraryPreserved = true;
  }
  if (pending.mode === 'merge') {
    const readwise = await applyDesktopReadwiseRekey(pending.key.privateKey, acceptance);
    keepOwnReadwiseSetup = readwise.groupUnconfigured;
  }
  const route = await runWithDatabaseConnectionOwner(() =>
    commitDesktopSyncGroupJoin(pending, groupInfo, { keepOwnReadwiseSetup, restoreBaseline }));
  saveDesktopSyncGroupRoute(route);
  await options.onMembershipCommitted?.();
  await exchangeDesktopSyncGroupMemberState(route).catch((error) => {
      console.info('[sync-group] watched source exchange will retry', {
        error: error instanceof Error ? error.message : String(error)
      });
    });
  notifyDesktopSyncGroupOverviewChanged();
  if (pending.mode === 'use-group') await requireInitialSyncComplete(route);
  else queueInitialSync(route);
  return runWithDatabaseConnectionOwner(() => loadDesktopSyncGroup());
}

async function resumeDesktopSyncGroupJoin(
  { adoption, group }: {
    adoption: Awaited<ReturnType<typeof loadSyncGroupLocalAdoption>>;
    group: ReturnType<typeof loadDesktopSyncGroup>;
  },
  options: CompleteDesktopSyncGroupJoinOptions
) {
  if (!adoption) {
    if (group) return group;
    throw new Error('sync_group_join_not_pending');
  }
  if (!group || group.group_id !== adoption.groupId) {
    throw new Error('sync_group_local_adoption_source_unavailable');
  }
  const route = loadDesktopSyncGroupRoutes(adoption.groupId).find((peer) => peer.peer_device_id === adoption.providerDeviceId) ?? {
    endpoint_url: adoption.endpointUrl, group_id: adoption.groupId,
    local_device_id: group.local_device_identity_key, peer_device_id: adoption.providerDeviceId,
    peer_device_name: adoption.providerDeviceName, peer_platform: adoption.providerPlatform
  };
  saveDesktopSyncGroupRoute(route);
  await options.onMembershipCommitted?.();
  await requireInitialSyncComplete(route);
  return runWithDatabaseConnectionOwner(() => loadDesktopSyncGroup());
}

function queueInitialSync(route: DesktopSyncGroupPeer) {
  // A phone cannot be dialled; it runs the first round with this device itself.
  if (isMobileSyncPlatform(route.peer_platform)) return;
  void runDesktopSyncCoordinator('initial', route)
    .catch((error) => {
      console.info('[sync-group] initial convergence will retry while the member remains active', {
        error: error instanceof Error ? error.message : String(error),
        peerDeviceId: route.peer_device_id
      });
    });
}

async function requireInitialSyncComplete(route: DesktopSyncGroupPeer) {
  const result = await runDesktopSyncCoordinator('initial', route);
  if (result.status === 'pending' && !await joinedWithItemsLeftOut(route)) throw new Error('sync_group_sync_incomplete');
}

/** The library was received except for items that could not sync; those are listed and keep being retried. */
function joinedWithItemsLeftOut(route: DesktopSyncGroupPeer) {
  return runWithDatabaseConnectionOwner(async () => {
    const db = createBetterSqliteDbPort(openDatabaseConnection().sqlite);
    return !await loadSyncGroupLocalAdoption(db) && (await loadPeerSyncUnsyncedItems(db, route.peer_device_id)).length > 0;
  });
}

function parseAcceptance(value: Record<string, unknown>, requestId: string): SyncGroupJoinAcceptance {
  if (value.request_id !== requestId || typeof value.expires_at !== 'string' ||
      !value.encrypted_group_info || typeof value.encrypted_group_info !== 'object') {
    throw new Error('sync_group_join_acceptance_invalid');
  }
  return value as unknown as SyncGroupJoinAcceptance;
}

function requiredText(value: unknown, error: string) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(error);
  return value;
}

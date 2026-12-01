import { parseReadwiseRekeyTable } from '../../../lib/core/sync/syncGroupMergeReadwiseTable';
import { parseSyncGroupRestoreBaselineNotice } from '../../../lib/core/sync/syncGroupMergeRestoreBaseline';
import {
  parseSyncGroupJoinGroupInfo,
  SYNC_GROUP_JOIN_CONTRACT_VERSION,
  type SyncGroupJoinAcceptance
} from '../../../lib/platform/syncGroupJoinContract';
import { parseSyncGroupJoinMode, type SyncGroupJoinMode } from '../../../lib/platform/syncGroupJoinMode';
import { verifySyncGroupJoinProvider } from '../../../lib/platform/syncGroupJoinProviderDevice';
import { createSyncGroupDeviceIdentity } from '../../../lib/platform/syncGroupUnifiedContract';
import { syncWireDeviceId } from '../../../lib/platform/syncWireDeviceId';

import { requestCompanionSyncGroupEndpoint } from './companion/network/companionSyncGroupHttpRequest';
import { runPendingCompanionSyncGroupAdoption } from './companion/sync/companionSyncGroupAdoptionRun';
import { joinCompanionSyncGroup, loadCompanionSyncGroup } from './companion/sync/syncGroupStore';
import {
  createCompanionSyncGroupJoinPublicKey,
  decryptCompanionSyncGroupJoinInfo,
  dropCompanionSyncGroupJoinPrivateKey
} from './companionSyncGroupJoinEncryption';
import { createCompanionUuid } from './companionUuid';
import { FolioleCompanionSync, normalizeEndpointUrl } from './companionWorkspaceRuntimeRepository';

const keyIds = new Map<string, { keyId: string; mode: SyncGroupJoinMode; groupId: string }>();

export async function requestCompanionSyncGroupJoin(args: {
  databasePath: string;
  endpointUrl: string;
  groupId: string;
  mode: SyncGroupJoinMode;
}) {
  const mode = parseSyncGroupJoinMode(args.mode);
  if (await loadCompanionSyncGroup()) throw new Error('sync_group_identity_mismatch');
  const device = await FolioleCompanionSync.loadSyncGroupDeviceIdentity({ database_path: args.databasePath });
  const keyId = createCompanionUuid();
  const publicKey = await createCompanionSyncGroupJoinPublicKey(keyId);
  const endpointUrl = normalizeEndpointUrl(args.endpointUrl);
  const response = await requestCompanionSyncGroupEndpoint(`${endpointUrl}/sync-group/join-requests`, {
    body: JSON.stringify({
      contract_version: SYNC_GROUP_JOIN_CONTRACT_VERSION,
      device,
      ephemeral_public_key: publicKey,
      group_id: args.groupId,
    }),
    headers: { 'Content-Type': 'application/json' }, method: 'POST'
  });
  if (!response.ok) {
    dropCompanionSyncGroupJoinPrivateKey(keyId);
    const error = await response.json().catch(() => null) as { error?: unknown } | null;
    if (typeof error?.error === 'string') throw new Error(error.error);
    throw new Error(`sync_group_join_request_http_${response.status}`);
  }
  const payload = await response.json() as { expires_at: string; request_id: string };
  keyIds.set(payload.request_id, { keyId, mode, groupId: args.groupId });
  return { endpoint_url: endpointUrl, expires_at: payload.expires_at,
    group_id: args.groupId, request_id: payload.request_id, status: 'pending' as const };
}

export async function completeCompanionSyncGroupJoin(args: {
  databasePath: string;
  endpointUrl: string;
  /** The wire ID discovery named the provider by. */
  providerDeviceId: string;
  requestId: string;
  onAccepted?(): void;
}) {
  const existing = await loadCompanionSyncGroup();
  if (existing) {
    if (!existing.devices.some((device) => syncWireDeviceId(device.device_identity_key) === args.providerDeviceId)) {
      throw new Error('sync_group_identity_mismatch');
    }
    args.onAccepted?.();
    await runPendingCompanionSyncGroupAdoption();
    cancelCompanionSyncGroupJoin(args.requestId);
    return existing;
  }
  const endpointUrl = normalizeEndpointUrl(args.endpointUrl);
  const response = await requestCompanionSyncGroupEndpoint(`${endpointUrl}/sync-group/join-acceptance`, {
    body: JSON.stringify({ request_id: args.requestId }),
    headers: { 'Content-Type': 'application/json' }, method: 'POST'
  });
  if (!response.ok) throw new Error(`sync_group_join_acceptance_http_${response.status}`);
  const acceptance = await response.json() as SyncGroupJoinAcceptance;
  const pending = keyIds.get(args.requestId);
  const keyId = pending?.keyId;
  if (!keyId || acceptance.request_id !== args.requestId) throw new Error('sync_group_join_acceptance_invalid');
  const plaintext = await decryptCompanionSyncGroupJoinInfo(keyId, acceptance.encrypted_group_info);
  const info = parseSyncGroupJoinGroupInfo(JSON.parse(plaintext));
  if (info.group_id !== pending!.groupId) throw new Error('sync_group_identity_mismatch');
  const provider = verifySyncGroupJoinProvider(info, args.providerDeviceId);
  const readwiseRekey = pending!.mode === 'merge' && acceptance.encrypted_readwise_rekey
    ? parseReadwiseRekeyTable(await decryptCompanionSyncGroupJoinInfo(keyId, acceptance.encrypted_readwise_rekey))
    : null;
  const restoreBaseline = pending!.mode === 'merge' && acceptance.encrypted_restore_baseline
    ? parseSyncGroupRestoreBaselineNotice(
      await decryptCompanionSyncGroupJoinInfo(keyId, acceptance.encrypted_restore_baseline))
    : undefined;
  const facts = await FolioleCompanionSync.loadSyncGroupDeviceIdentity({ database_path: args.databasePath });
  const group = await joinCompanionSyncGroup({
    mode: pending!.mode,
    endpointUrl,
    device: createSyncGroupDeviceIdentity({ device_anchor: facts.device_anchor, group_id: info.group_id,
      library_path: facts.canonical_library_path, path_flavor: facts.path_flavor }),
    deviceName: facts.device_name,
    displayName: info.display_name,
    platform: facts.platform,
    provider,
    workgroupKey: info.workgroup_key,
    readwiseRekey,
    restoreBaseline
  });
  args.onAccepted?.();
  if (pending!.mode === 'use-group') await runPendingCompanionSyncGroupAdoption();
  dropCompanionSyncGroupJoinPrivateKey(keyId);
  keyIds.delete(args.requestId);
  return group;
}

export function cancelCompanionSyncGroupJoin(requestId: string) {
  const keyId = keyIds.get(requestId)?.keyId;
  if (keyId) dropCompanionSyncGroupJoinPrivateKey(keyId);
  keyIds.delete(requestId);
}

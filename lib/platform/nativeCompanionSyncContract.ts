import type { WorkspaceSnapshot } from '../core/database/workspaceSnapshot.js';

import type { SyncGroupPayload } from './syncGroupContract.js';
import type { SyncProtocolDescriptor } from './syncProtocolContract.js';
import type { SyncTriggerReason } from './syncTriggerContract.js';
import type { WebDavRelayOverview } from './webDavRelayContract.js';

export type { NativeCompanionSignedRequestHeaders } from './nativeCompanionSignedRequestContract.js';

export interface NativeCompanionFramedSyncTransferRequest {
  endpoint_url: string;
  include_current_node: boolean;
  frontier_fact_ids?: readonly string[];
  object_id: string;
  object_type: string;
  receiver_device_id: string;
  receiver_library_epoch: string;
  required_relation_ids: readonly string[];
  review_fact_ids: readonly string[];
  state_fact_ids: readonly string[];
  sync_group_id: string;
  transfer_id?: string;
}

export interface NativeCompanionFramedSyncTransferReceipt {
  applied_state_hash: string;
  content_id: string;
  receiver_device_id: string;
  receiver_library_epoch: string;
  transfer_id: string;
}

export interface NativeCompanionFramedSyncStagedTransfer {
  staging_kind: 'android' | 'ios';
  staging_path: string;
  transfer_id: string;
  sender_device_id: string;
  sender_library_epoch: string;
  receiver_device_id: string;
  receiver_library_epoch: string;
  resource_storage_keys: readonly string[];
}

export interface NativeCompanionFramedSyncInventoryRequest {
  summary_only?: boolean;
  detail_global_ids?: readonly string[];
  endpoint_url: string;
  receiver_device_id: string;
  receiver_library_epoch: string;
  sync_group_id: string;
}

export type NativeCompanionFramedSyncTransferBatchRequest = NativeCompanionFramedSyncInventoryRequest & {
  transfers: readonly Omit<NativeCompanionFramedSyncTransferRequest, keyof NativeCompanionFramedSyncInventoryRequest>[];
};

export type NativeCompanionFramedSyncTransferBatchOutcome = {
  kind: 'committed';
  object_id: string;
  object_type: string;
  receipt: NativeCompanionFramedSyncTransferReceipt;
} | {
  kind: 'deferred';
  object_id: string;
  object_type: string;
  error: string;
};

export interface NativeCompanionFramedSyncTransferBatchResult {
  outcomes: readonly NativeCompanionFramedSyncTransferBatchOutcome[];
}

export interface NativeCompanionFramedSyncInventoryEntry {
  frontier_fact_ids: readonly string[];
  global_id: string;
  object_type: string;
  required_relation_ids: readonly string[];
  resource_hashes: readonly string[];
  review_fact_ids: readonly string[];
  state_fact_ids: readonly string[];
  shared_state_hash: string;
  version_states?: readonly string[];
  current_version_id?: string;
  unready?: boolean;
}

export interface NativeCompanionFramedSyncInventoryResult {
  entries: readonly NativeCompanionFramedSyncInventoryEntry[];
  round_id: string;
}

export interface NativeCompanionFramedSyncPullRequest extends NativeCompanionFramedSyncInventoryRequest {
  frontier_fact_ids: readonly string[];
  object_id: string;
  object_type: string;
  required_relation_ids: readonly string[];
  resource_hashes: readonly string[];
  review_fact_ids: readonly string[];
  state_fact_ids: readonly string[];
  round_id: string;
  resources?: readonly NativeCompanionFramedSyncResourceDemand[];
}

export type NativeCompanionFramedSyncPullSelection = Omit<NativeCompanionFramedSyncPullRequest,
  keyof NativeCompanionFramedSyncInventoryRequest | 'round_id' | 'resources'>;

export interface NativeCompanionFramedSyncPullBatchRequest extends NativeCompanionFramedSyncInventoryRequest {
  round_id: string;
  requests: readonly NativeCompanionFramedSyncPullSelection[];
}

export interface NativeCompanionFramedSyncPullBatchResult {
  received: readonly {
    object_id: string;
    object_type: string;
    receipt: NativeCompanionFramedSyncTransferReceipt;
  }[];
}

export interface NativeCompanionFramedSyncResourceDemand {
  demand_id: string;
  global_id: string;
  version_id: string;
  body_hash: string;
  storage_key: string;
  shared_state_hash: string;
}

export interface NativeCompanionSyncEvent {
  endpoint_url: string | null;
  id: string;
  kind?: 'diagnostic' | 'legacy_event' | 'run_finished' | 'run_started' | 'stage_finished';
  message: string;
  occurred_at: string;
  result?: 'blocked' | 'cancelled' | 'completed' | 'failed' | 'partial' | 'retrying' | 'system_fault' | 'waiting';
  run_id?: string;
  started_at?: string;
  status: 'completed' | 'failed' | 'skipped' | 'started';
  summary?: NativeCompanionSyncEventSummary;
  trigger_reason?: SyncTriggerReason;
}

export interface NativeCompanionSyncEventSummary {
  database_duration_ms?: number;
  attachment_duration_ms?: number;
  attachment_count?: number;
  received_count?: number;
  /** Diagnostics only: delivered objects per type, with permanent deletion records counted separately. */
  received_by_type?: Record<string, number>;
  sent_by_type?: Record<string, number>;
  change_count: number;
  desktop_review_count?: number;
  duration_ms?: number;
  waiting_confirmation_count?: number;
  waiting_send_count?: number;
}

export interface NativeCompanionWorkspaceSyncState {
  endpoint_url: string | null;
  last_synced_at: string | null;
  remembered_targets: string[];
  sync_events: NativeCompanionSyncEvent[];
  sync_onboarding_status: 'accepted' | 'completed' | 'dismissed' | 'pending';
  workspace_snapshot: WorkspaceSnapshot | null;
}

export interface NativeCompanionReadableArticlePayload {
  readable_article: {
    content: string;
    body_blob_hash?: string | null;
    content_status?: 'empty' | 'failed' | 'fetching' | 'missing' | 'ready';
    node_id: string;
    title: string;
  } | null;
}

export interface CompanionWorkspaceVersionPayload {
  app_version: string;
  desktop_name: string;
  exported_at: string;
  has_snapshot: boolean;
  peer_id: string;
  workspace_version: string | null;
}

export interface CompanionWorkspaceDiscoveryPayload {
  app_version: string;
  group_display_name: string;
  group_id: string;
  group_tag: string;
  protocol: SyncProtocolDescriptor;
  provider_device_id: string;
  provider_device_name: string;
  provider_platform: string;
  runtime_instance_id: string;
  topology_role: null;
  foreground?: boolean; // Absent from older desktops: not in the foreground.
}

export interface SyncGroupJoinEncryptedInfoPayload {
  algorithm: 'ECDH-P256-HKDF-SHA256-AES-GCM';
  ciphertext: string;
  iv: string;
  salt: string;
  server_public_key: string;
}

export interface DesktopSyncGroupJoinRequestSummaryPayload {
  device_name: string;
  expires_at: string;
  platform: string;
  request_id: string;
  requested_at: string;
  status: 'accepted' | 'pending';
}

export interface DesktopCompanionSyncServerStatusPayload {
  active_device_count: number;
  advertised_urls: string[];
  last_error: string | null;
  pending_join_request_count: number;
  port: number | null;
  state: 'failed' | 'running' | 'stopped';
  topology_role: null;
  topology_status: 'observing' | 'ready' | 'no_devices' | 'incompatible';
}

export interface DesktopSyncGroupJoinCandidatePayload {
  endpoint_url: string;
  group_display_name: string;
  group_id: string;
  group_tag: string;
  provider_device_id: string;
  provider_device_name: string;
  provider_platform: string;
}

export interface DesktopSyncGroupJoinRequestPayload {
  endpoint_url: string;
  expires_at: string;
  group_id: string;
  request_id: string;
  status: 'pending';
}

export interface DesktopSyncGroupOverviewPayload {
  webdav_relay?: WebDavRelayOverview;
  pending_backup_restore?: string | null;
  /** This library is being replaced with a phone's data, which only the phone being available can finish. */
  replacing_from_phone?: boolean;
  /** This device has not completed a sync for longer than the group keeps history for it. */
  expired_member?: boolean;
  /** Items that did not sync with a peer and are still retried. */
  unsynced_items?: import('../core/sync/syncUnsyncedView.js').SyncUnsyncedViewItem[];
  discovery_error: 'permission_required' | 'unavailable' | null;
  host_platform: string | null;
  watched_folder_conflicts?: import('./watchedFolderConflictContract.js').WatchedFolderConflict[];
  current_device?: { device_name: string; platform: string } | null;
  join_candidates?: DesktopSyncGroupJoinCandidatePayload[];
  join_request?: DesktopSyncGroupJoinRequestPayload | null;
  join_requests: DesktopSyncGroupJoinRequestSummaryPayload[];
  server_status: DesktopCompanionSyncServerStatusPayload;
  sync_group?: SyncGroupPayload | null;
  sync_enabled: boolean;
  sync_paused: boolean;
  participating: boolean;
  removing_devices: import('./syncGroupRemovalModel.js').SyncGroupRemovingEntry[];
}

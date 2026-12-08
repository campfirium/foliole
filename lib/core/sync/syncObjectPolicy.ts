import type { DataRecovery } from '../database/settingDataPolicy.js';

export type SyncScope = 'cache' | 'device' | 'event' | 'host' | 'workspace';
export type SyncPolicyCategory =
  | 'activity'
  | 'content'
  | 'diagnostic'
  | 'reading'
  | 'resource'
  | 'review'
  | 'settings'
  | 'structure'
  | 'ui_session';

export interface SyncObjectPolicy {
  category: SyncPolicyCategory;
  conflict: 'causal_position' | 'append_only_idempotent' | 'max_counter' | 'cache_refresh' | 'device_private' | 'host_private' | 'lww';
  scope: SyncScope;
  key: string;
  objectType: string | null;
  pushIssue: 'diagnostic' | 'review_required';
  storage: readonly string[];
  userVisible: boolean;
  recovery: DataRecovery;
  ownership: 'workspace' | 'device' | 'source';
  ownerVia?: 'watched_folder';
}

export const SYNC_OBJECT_POLICIES: readonly SyncObjectPolicy[] = [
  policy('daily_flow', 'daily_flow', 'review', 'event', 'append_only_idempotent', ['daily_flow_sync_facts'], true),
  policy('node', 'node', 'structure', 'workspace', 'lww', ['nodes'], true),
  policy('parent_child_order', 'parent_child_order', 'structure', 'workspace', 'lww', ['parent_child_order'], true),
  policy('external_document', 'external_document', 'structure', 'workspace', 'lww', ['external_documents'], true),
  { ...policy('external_folder', 'external_folder', 'structure', 'workspace', 'lww', ['external_search_folders'], true),
    ownership: 'device' },
  // RSS: posts are written only by the fetching computer; read/ignored and progress merge from any device.
  policy('feed_source', 'feed_source', 'structure', 'workspace', 'lww', ['feed.feed_sources'], true),
  policy('feed_item', 'feed_item', 'content', 'workspace', 'lww', ['feed.feed_items'], true),
  policy('feed_item_state', 'feed_item_state', 'reading', 'workspace', 'causal_position', ['feed.feed_item_state'], true),
  // Moving fetching to another computer: request, reply with the configuration, claim.
  policy('feed_handoff', 'feed_handoff', 'structure', 'workspace', 'lww', ['feed.feed_handoffs'], true),
  policy('feed_item_progress', 'feed_item_progress', 'reading', 'workspace', 'causal_position', ['feed.feed_item_progress'], true, 'diagnostic'),
  { ...policy('import_source', 'import_source', 'structure', 'workspace', 'lww', ['import_sources'], true),
    ownership: 'source', ownerVia: 'watched_folder' },
  { ...policy('watched_folder', 'watched_folder', 'structure', 'workspace', 'lww', ['watched_folder_bindings'], true),
    ownership: 'device' },
  policy('content_blobs', null, 'resource', 'cache', 'cache_refresh', ['content_blobs', 'content_blob_data'], true, 'diagnostic'),
  policy(
    'node_open_state', 'node_open_state', 'activity', 'workspace', 'lww',
    ['node_open_state'], true, 'diagnostic'
  ),
  policy('node_reading_resume', 'node_reading_resume', 'reading', 'workspace', 'causal_position', ['node_reading_resume'], true, 'diagnostic'),
  policy('node_reading', 'node_reading', 'reading', 'workspace', 'lww', ['node_reading'], true),
  policy('node_reading.reading_position', 'node_reading', 'reading', 'host', 'host_private', ['node_reading_host_state'], true, 'diagnostic'),
  policy('node_reading_host_state', null, 'reading', 'host', 'host_private', ['node_reading_host_state'], true, 'diagnostic'),
  policy('node_text_alternative', 'node_text_alternative', 'content', 'workspace', 'lww', ['node_text_alternatives'], true),
  policy('review_log', null, 'review', 'event', 'append_only_idempotent', ['review_log'], true),
  policy('foreground_source', 'foreground_source', 'activity', 'workspace', 'max_counter',
    ['foreground_daily_time'], true),
  policy('topic_daily_count', 'topic_daily_count', 'review', 'workspace', 'append_only_idempotent',
    ['topic_daily_count_entries', 'topic_daily_counts'], true),
  policy('setting.workspace', 'setting', 'settings', 'workspace', 'lww', ['setting_records'], true),
  policy('setting.host', 'setting', 'settings', 'host', 'host_private', ['setting_records'], true, 'diagnostic'),
  policy('view_state.active_node', 'view_state', 'ui_session', 'host', 'host_private', ['workspace_meta'], true, 'diagnostic'),
  policy('view_state.node', 'view_state', 'ui_session', 'host', 'host_private', ['node_view_state'], true, 'diagnostic'),
  policy('node_view_state', null, 'ui_session', 'host', 'host_private', ['node_view_state'], true, 'diagnostic'),
];

export const SYNC_POLICY_DEVICE_PRIVATE_OBJECT_TYPES = uniqueObjectTypes(
  SYNC_OBJECT_POLICIES.filter((item) => item.scope === 'device')
);

export const SYNC_POLICY_HOST_PRIVATE_OBJECT_TYPES = uniqueObjectTypes(
  SYNC_OBJECT_POLICIES.filter((item) => item.scope === 'host')
);

export const SYNC_POLICY_REVIEW_REQUIRED_PUSH_ISSUE_TYPES = uniqueObjectTypes(
  SYNC_OBJECT_POLICIES.filter((item) => item.pushIssue === 'review_required')
);

export function isReviewRequiredPushIssueObjectType(objectType: string) {
  return SYNC_POLICY_REVIEW_REQUIRED_PUSH_ISSUE_TYPES.includes(objectType);
}

export function isBlockingAckForDirtyRetry(input: { object_type: string; status: string }) {
  return input.status === 'accepted' || input.status === 'already_applied' || isReviewRequiredPushIssueObjectType(input.object_type);
}

export function syncPolicySqlInList(values: readonly string[]) {
  return values.map((value) => `'${value.replaceAll("'", "''")}'`).join(', ');
}

function policy(
  key: string,
  objectType: string | null,
  category: SyncPolicyCategory,
  scope: SyncScope,
  conflict: SyncObjectPolicy['conflict'],
  storage: readonly string[],
  userVisible: boolean,
  pushIssue: SyncObjectPolicy['pushIssue'] = 'review_required'
): SyncObjectPolicy {
  return { category, conflict, scope, key, objectType, pushIssue, storage, userVisible,
    ownership: scope === 'device' || scope === 'host' ? 'device' : 'workspace',
    recovery: category === 'diagnostic' ? 'regenerated' : 'saved' };
}

function uniqueObjectTypes(items: readonly SyncObjectPolicy[]) {
  return [...new Set(items.map((item) => item.objectType).filter((value): value is string => value !== null))].sort();
}

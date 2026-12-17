export type NativeSyncObjectType =
  | 'attachment'
  | 'external_document'
  | 'external_folder'
  | 'feed_handoff'
  | 'feed_item'
  | 'feed_item_progress'
  | 'feed_item_state'
  | 'feed_source'
  | 'import_run'
  | 'import_source'
  | 'node'
  | 'parent_child_order'
  | 'node_open_state'
  | 'node_reading_resume'
  | 'node_reading'
  | 'node_review'
  | 'topic_daily_count'
  | 'foreground_source'
  | 'daily_flow'
  | 'node_text_alternative'
  | 'setting'
  | 'watched_folder'
  | 'view_state';

export interface NativeSyncPeer {
  last_seen_version_cursor: string | null;
  last_synced_at: string | null;
  peer_id: string;
  status: 'paired' | 'revoked' | 'stale';
  updated_at: string;
}

export interface NativeSyncIndexEntry {
  content_hash: string | null;
  object_id: string;
  object_type: NativeSyncObjectType;
  sync_version_id: string | null;
  updated_at: string;
}

export interface NativeSyncObjectRecord {
  content_hash: string;
  deleted_at: string | null;
  object_id: string;
  object_type: Exclude<NativeSyncObjectType, 'import_run' | 'node'>;
  payload_json: string | null;
  updated_at: string;
}

export interface NativeSyncStateObjectRecord extends NativeSyncObjectRecord {
  base_content_hash?: string | null;
  last_modified_by_host_name: string;
  state_seq: number;
}

export interface NativeSyncPackApplyResult {
  participating_article_ids?: string[];
  applied_blob_count: number;
  applied_group_fact_count?: number;
  applied_object_count: number;
  applied_review_op_ids?: string[];
  handled_conflict_count?: number;
  pre_sync_backup_path?: string;
  frontier_state_seq?: number;
  round_rebased?: boolean;
  restore_pending?: boolean;
  source_epoch?: string;
  to_state_seq: number;
  verified_empty_page?: boolean;
}

export interface NativeSyncChangeCursor {
  change_id: string;
  created_at: string;
}

export interface NativeSyncReviewLogRecord {
  grade: number;
  id: string;
  node_id: string;
  op_id: string;
  reviewed_at: string;
  scheduler_version: string;
  host_name: string;
  kind: 'review' | 'reset' | 'void';
  voids_op_id: string | null;
}

export interface NativeSyncReviewLogDraft {
  opId?: string;
  cardAfter: {
    due: string;
    stability: number;
    difficulty: number;
  };
  cardBefore: {
    due: string;
    stability: number;
    difficulty: number;
  };
  grade: 1 | 2 | 3 | 4;
  reviewedAt: string;
  schedulerVersion: string;
}

export interface NativeSyncNodeAttachmentRef {
  attachment_id: string;
  role: string;
}

export interface NativeSyncNodeRecord {
  alternative_bodies?: Array<{ hash: string; text: string }>;
  ancestor_version_ids: import('../core/sync/nodeVersionAncestry.js').NodeVersionAncestry;
  body_text?: string | null;
  content_hash: string | null;
  host_name: string | null;
  is_tombstone?: boolean;
  object_id: string;
  object_type: 'node';
  parent_version_id: string | null;
  parent_version_ids?: string[];
  snapshot: {
    initial_review_due?: string;
    text_alternatives?: Array<{
      id: string; body_blob_hash: string; source_host_name: string;
      created_at: string; expires_at: string;
    }>;
    text_selection?: { version_id: string; created_at: string };
    anchor_link: string | null;
    anchor_resolution_status?: 'resolved' | 'unmapped_ambiguous' | 'unmapped_missing' | null;
    anchor_source_version_id?: string | null;
    attachments: NativeSyncNodeAttachmentRef[];
    resource_references?: string;
    body_blob_hash?: string | null;
    body_deleted?: boolean;
    deleted_version_metadata_digest?: string;
    content?: string | null;
    created_at: string;
    deleted_at: string | null;
    desired_retention: number | null;
    enable_short_term?: boolean | null;
    sequential_reading_enabled?: boolean | null;
    shelved_at?: string | null;
    manual_child_order?: string | null;
    hide_title_heading: boolean;
    id: string;
    image_regions: string | null;
    image_sources?: string | null;
    import_content_fingerprint?: string | null;
    import_source_fingerprint?: string | null;
    is_title_manual: boolean;
    kind: string;
    opening_text: string | null;
    parent_id: string | null;
    position?: number | null;
    priority: number | null;
    enforce_priority?: true;
    /** Whole leading YAML block (delimiters included); absent when the node has none. */
    frontmatter?: string;
    reveal: string | null;
    title: string;
    updated_at: string;
    virtual_filter: string | null;
  };
  updated_at: string;
  version_created_at: string | null;
  version_id: string | null;
}

export interface NativeSyncNodeConflictRecord {
  conflict_version_id: string | null;
  content_hash: string | null;
  detected_at?: string;
  host_name: string | null;
  object_id: string;
  parent_version_id: string | null;
  snapshot: NativeSyncNodeRecord['snapshot'];
  updated_at: string;
}

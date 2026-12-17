import { CORE_INDEX_SCHEMA_STATEMENTS, NODE_IMPORT_FINGERPRINT_INDEX_SCHEMA } from './coreIndexSchemaStatements.js';
import { NODE_SYNC_TOMBSTONE_SCHEMA_STATEMENTS } from './nodeSyncTombstoneSchemaStatements.js';
import { READING_RESUME_SCHEMA } from './readingResumeSchema.js';
import { LEGACY_REVIEW_CALENDAR_INDEX } from './reviewCalendarLegacyIndex.js';

export const ANDROID_COMPANION_CORE_SCHEMA_STATEMENTS = [
  READING_RESUME_SCHEMA,
  `CREATE TABLE IF NOT EXISTS nodes (
    id TEXT PRIMARY KEY,
    parent_id TEXT REFERENCES nodes(id),
    kind TEXT NOT NULL DEFAULT 'topic',
    priority INTEGER,
    enforce_priority INTEGER,
    frontmatter TEXT,
    desired_retention REAL,
    enable_short_term INTEGER,
    sequential_reading_enabled INTEGER,
    shelved_at TEXT,
    initial_review_due TEXT,
    manual_child_order TEXT,
    title TEXT NOT NULL,
    is_title_manual INTEGER NOT NULL DEFAULT 0,
    hide_title_heading INTEGER NOT NULL DEFAULT 0,
    content TEXT NOT NULL DEFAULT '',
    body_blob_hash TEXT,
    opening_text TEXT,
    virtual_filter TEXT,
    reveal TEXT,
    anchor_link TEXT,
    anchor_resolution_status TEXT,
    anchor_source_version_id TEXT,
    image_regions TEXT,
    image_sources TEXT,
    resource_references TEXT NOT NULL DEFAULT '[]',
    import_source_fingerprint TEXT,
    import_content_fingerprint TEXT,
    position INTEGER,
    current_version_id TEXT,
    last_modified_by_host_name TEXT,
    sync_dirty INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS node_review (
    node_id TEXT PRIMARY KEY REFERENCES nodes(id),
    due TEXT NOT NULL,
    last_review_at TEXT,
    state INTEGER NOT NULL DEFAULT 0,
    stability REAL NOT NULL DEFAULT 0,
    stability_fast REAL NOT NULL DEFAULT 0,
    difficulty REAL NOT NULL DEFAULT 0,
    elapsed_days REAL NOT NULL DEFAULT 0,
    scheduled_days REAL NOT NULL DEFAULT 0,
    reps INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS node_reading (
    node_id TEXT PRIMARY KEY REFERENCES nodes(id),
    interval_duration_ms INTEGER NOT NULL DEFAULT 0,
    interval_growth_factor REAL NOT NULL DEFAULT 1,
    last_handled_at TEXT NOT NULL,
    next_at TEXT NOT NULL,
    priority REAL NOT NULL DEFAULT 0,
    repetition_count INTEGER NOT NULL DEFAULT 0,
    state TEXT NOT NULL DEFAULT 'active',
    history_order_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS node_open_state (
    node_id TEXT PRIMARY KEY REFERENCES nodes(id) ON DELETE CASCADE,
    last_opened_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS node_reading_host_state (
    node_id TEXT NOT NULL REFERENCES nodes(id),
    host_name TEXT NOT NULL,
    reading_position INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (node_id, host_name)
  )`,
  `CREATE TABLE IF NOT EXISTS review_log (
    id TEXT PRIMARY KEY,
    op_id TEXT NOT NULL UNIQUE,
    host_name TEXT NOT NULL,
    node_id TEXT NOT NULL REFERENCES nodes(id),
    grade INTEGER NOT NULL,
    scheduler_version TEXT NOT NULL,
    reviewed_at TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'review' CHECK(kind IN ('review', 'reset', 'void')),
    voids_op_id TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS node_sync_versions (
    version_id TEXT PRIMARY KEY,
    object_id TEXT NOT NULL,
    parent_version_id TEXT,
    host_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    body_text TEXT,
    snapshot_json TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS node_sync_version_parents (
    version_id TEXT NOT NULL REFERENCES node_sync_versions(version_id) ON DELETE CASCADE,
    parent_version_id TEXT NOT NULL,
    ordinal INTEGER NOT NULL,
    PRIMARY KEY (version_id, parent_version_id),
    UNIQUE (version_id, ordinal)
  )`,
  ...NODE_SYNC_TOMBSTONE_SCHEMA_STATEMENTS,
  `CREATE TABLE IF NOT EXISTS node_sync_conflicts (
    conflict_version_id TEXT PRIMARY KEY,
    object_id TEXT NOT NULL,
    parent_version_id TEXT,
    host_name TEXT,
    content_hash TEXT,
    snapshot_json TEXT NOT NULL,
    detected_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_node_sync_conflicts_object_detected
    ON node_sync_conflicts (object_id, detected_at)`,
  `CREATE TABLE IF NOT EXISTS node_text_alternatives (
    alternative_id TEXT PRIMARY KEY,
    node_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    source_version_id TEXT NOT NULL, body_text TEXT NOT NULL, source_host_name TEXT NOT NULL,
    created_at TEXT NOT NULL, status TEXT NOT NULL, updated_at TEXT NOT NULL,
    body_blob_hash TEXT NOT NULL DEFAULT '', expires_at TEXT NOT NULL DEFAULT '',
    resource_references TEXT NOT NULL DEFAULT '[]', image_sources TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_node_text_alternatives_active
    ON node_text_alternatives(node_id, status, created_at)`,
  `CREATE TABLE IF NOT EXISTS node_order (
    node_id TEXT PRIMARY KEY REFERENCES nodes(id),
    position INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS workspace_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS node_view_state (
    node_id TEXT NOT NULL REFERENCES nodes(id),
    host_name TEXT NOT NULL,
    scroll_top INTEGER NOT NULL DEFAULT 0,
    reading_offset INTEGER,
    selection_from INTEGER,
    selection_to INTEGER,
    source TEXT NOT NULL DEFAULT 'user-scroll',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (node_id, host_name)
  )`,
  `CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    original_name TEXT,
    mime_type TEXT,
    size_bytes INTEGER,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS node_attachments (
    node_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    attachment_id TEXT NOT NULL REFERENCES attachments(id),
    role TEXT NOT NULL,
    PRIMARY KEY (node_id, attachment_id, role)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_node_attachments_attachment_id ON node_attachments (attachment_id)',
  ...CORE_INDEX_SCHEMA_STATEMENTS,
  LEGACY_REVIEW_CALENDAR_INDEX,
  ...NODE_IMPORT_FINGERPRINT_INDEX_SCHEMA
];

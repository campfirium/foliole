import { FEED_GAP_SCHEMA } from '../feed/feedGaps.js';
import { FEED_SUBSCRIPTION_SCHEMA } from '../feed/feedSubscriptionSchema.js';
import { PDF_TEXT_ARTIFACT_SCHEMA } from '../sync/pdfTextArtifact.js';

import { ATTACHMENT_DEMAND_SCHEMA } from './attachmentDemandSchema.js';
import { ATTACHMENT_REFERENCE_CACHE_SCHEMA } from './attachmentReferenceCacheSchema.js';
import { PARENT_ORDER_FACT_SCHEMA } from './currentParentOrderSchema.js';
import { DAILY_FLOW_LOCAL_APPLICATION_SCHEMA } from './dailyFlowLocalApplicationSchema.js';
import { DAILY_FLOW_CURRENT_SCHEMA } from './dailyFlowSchema.js';
import { DAILY_FLOW_SYNC_MERGE_INDEXES } from './dailyFlowSyncMergeMigration.js';
import { DAILY_FLOW_SYNC_SCHEMA } from './dailyFlowSyncSchema.js';
import { DAILY_FLOW_TABLE_SCHEMA } from './dailyFlowTableSchema.js';
import { DATA_MIGRATION_STATE_SCHEMA_STATEMENTS } from './dataMigrationState.js';
import { DESKTOP_CORE_SCHEMA_STATEMENTS } from './desktopCoreSchemaStatements.js';
import { DESKTOP_RESOURCE_SCHEMA_STATEMENTS } from './desktopResourceSchemaStatements.js';
import { WATCHED_FOLDER_BINDING_SCHEMA_STATEMENTS } from './desktopSourceConnectionSchemaStatements.js';
import { DESKTOP_SOURCE_SCHEMA_STATEMENTS } from './desktopSourceSchemaStatements.js';
import { EXTERNAL_DOCUMENT_READ_INDEX_STATEMENTS } from './externalDocumentReadIndexes.js';
import { EXTERNAL_DOCUMENT_SCHEMA_STATEMENTS } from './externalDocumentSchemaStatements.js';
import { EXTERNAL_SEARCH_QUEUE_SCHEMA } from './externalSearchQueueSchema.js';
import { FOREGROUND_TIME_SCHEMA } from './foregroundTimeSchema.js';
import { FRAMED_SYNC_DIGEST_SCHEMA } from './framedSyncDigestSchema.js';
import { FRAMED_SYNC_INVENTORY_SCHEMA } from './framedSyncInventorySchema.js';
import { IMPORT_LOOKUP_INDEX_SCHEMA } from './importLookupIndexes.js';
import { KEEP_IMPORT_SCHEMA_STATEMENTS } from './keepImportSchemaStatements.js';
import { LEGACY_BODY_MIGRATION_SCHEMA } from './legacyBodyMigrationSchema.js';
import { isLegacyOrderingSchema } from './legacyStorageRetirementMigration.js';
import { DESKTOP_LOCAL_DERIVED_INDEX_SCHEMA } from './localDerivedIndexMigration.js';
import { LOCAL_FILE_SCHEMA_STATEMENTS } from './localFileSchemaStatements.js';
import { NODE_VERSION_RETENTION_INDEX_SCHEMA } from './nodeVersionRetentionIndexSchema.js';
import { NODE_VERSION_RETENTION_SCHEMA_STATEMENTS } from './nodeVersionRetentionSchemaStatements.js';
import { WATCHED_FOLDER_CONFLICT_SCHEMA_STATEMENTS } from './numberedMigrationWatchedFolderConflicts.js';
import { PDF_ATTACHMENT_NODE_INDEX_SCHEMA } from './pdfAttachmentNodeIndex.js';
import { PDF_INDEX_STATE_SCHEMA_STATEMENTS } from './pdfIndexStateSchema.js';
import { READWISE_HOST_SETTINGS_VERSION_GUARDS } from './readwiseHostSettingsVersionMigration.js';
import { isRetiredAttachmentSchema } from './retiredAttachmentSchema.js';
import { isRetiredSyncSchema } from './retiredSyncSchema.js';
import { LEGACY_REVIEW_CALENDAR_INDEX } from './reviewCalendarLegacyIndex.js';
import { REVIEW_DAILY_COUNT_SCHEMA } from './reviewDailyCountSchema.js';
import { SEARCH_INDEX_INVALIDATION_SCHEMA_STATEMENTS } from './searchIndexInvalidationSchemaStatements.js';
import { SOURCE_DISPOSITION_SCHEMA_STATEMENTS } from './sourceDispositionSchemaStatements.js';
import { STORED_IMPORT_LOCATOR_SCHEMA } from './storedImportLocatorSchema.js';
import { SYNC_GROUP_RESTORE_SCHEMA_STATEMENTS } from './syncGroupRestoreSchemaStatements.js';
import { SYNC_GROUP_SCHEMA_STATEMENTS } from './syncGroupSchemaStatements.js';
import { SYNC_SCHEMA_STATEMENTS } from './syncSchemaStatements.js';
import { WEB_DAV_RELAY_REVIEW_SEQUENCE_SCHEMA } from './webDavRelayReviewSequence.js';

export const DESKTOP_FRESH_SCHEMA_STATEMENTS = [
  ...DESKTOP_CORE_SCHEMA_STATEMENTS,
  ...ATTACHMENT_REFERENCE_CACHE_SCHEMA,
  ...DAILY_FLOW_CURRENT_SCHEMA,
  ...DAILY_FLOW_SYNC_SCHEMA,
  ...DAILY_FLOW_TABLE_SCHEMA,
  ...DAILY_FLOW_LOCAL_APPLICATION_SCHEMA,
  ...DAILY_FLOW_SYNC_MERGE_INDEXES,
  ...NODE_VERSION_RETENTION_INDEX_SCHEMA,
  ...REVIEW_DAILY_COUNT_SCHEMA,
  LEGACY_REVIEW_CALENDAR_INDEX,
  ...FOREGROUND_TIME_SCHEMA,
  ...DESKTOP_RESOURCE_SCHEMA_STATEMENTS.slice(0, 6),
  ...KEEP_IMPORT_SCHEMA_STATEMENTS,
  ...DESKTOP_RESOURCE_SCHEMA_STATEMENTS.slice(6),
  ...PDF_INDEX_STATE_SCHEMA_STATEMENTS,
  ...PDF_ATTACHMENT_NODE_INDEX_SCHEMA,
  PDF_TEXT_ARTIFACT_SCHEMA,
  ...WATCHED_FOLDER_BINDING_SCHEMA_STATEMENTS,
  ...WATCHED_FOLDER_CONFLICT_SCHEMA_STATEMENTS,
  ...DESKTOP_SOURCE_SCHEMA_STATEMENTS,
  ...SYNC_SCHEMA_STATEMENTS,
  ...WEB_DAV_RELAY_REVIEW_SEQUENCE_SCHEMA,

  ...SYNC_GROUP_SCHEMA_STATEMENTS,
  ...SYNC_GROUP_RESTORE_SCHEMA_STATEMENTS,
  ...NODE_VERSION_RETENTION_SCHEMA_STATEMENTS,
  ...PARENT_ORDER_FACT_SCHEMA,
  ...ATTACHMENT_DEMAND_SCHEMA,

  ...EXTERNAL_DOCUMENT_SCHEMA_STATEMENTS,
  ...EXTERNAL_DOCUMENT_READ_INDEX_STATEMENTS,
  ...LOCAL_FILE_SCHEMA_STATEMENTS,
  ...SOURCE_DISPOSITION_SCHEMA_STATEMENTS,
  ...SEARCH_INDEX_INVALIDATION_SCHEMA_STATEMENTS,
  ...READWISE_HOST_SETTINGS_VERSION_GUARDS,
  ...STORED_IMPORT_LOCATOR_SCHEMA,
  ...EXTERNAL_SEARCH_QUEUE_SCHEMA,
  ...LEGACY_BODY_MIGRATION_SCHEMA,
  ...DATA_MIGRATION_STATE_SCHEMA_STATEMENTS,

  ...FRAMED_SYNC_INVENTORY_SCHEMA,
  ...FRAMED_SYNC_DIGEST_SCHEMA,
  ...DESKTOP_LOCAL_DERIVED_INDEX_SCHEMA,
  ...IMPORT_LOOKUP_INDEX_SCHEMA,
  ...FEED_SUBSCRIPTION_SCHEMA,
  ...FEED_GAP_SCHEMA
].filter((statement) => !isRetiredAttachmentSchema(statement) && !isLegacyOrderingSchema(statement) && !isRetiredSyncSchema(statement));

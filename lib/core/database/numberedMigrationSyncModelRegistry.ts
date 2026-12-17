import { migrateFeedGapEvents } from '../feed/feedGaps.js';
import {
  migrateFeedAllowPrivateNetworkSetting,
  migrateFeedSubscriptionFullText,
  migrateFeedSubscriptionLocalOnly,
  migrateFeedSubscriptionManagement,
  migrateFeedSubscriptions
} from '../feed/feedSubscriptionSchema.js';

import { migrateAttachmentDemands } from './attachmentDemandSchema.js';
import { retireAttachmentInventory } from './attachmentInventoryRetirementMigration.js';
import { migrateAttachmentReferenceCache, resetAttachmentReferenceCache } from './attachmentReferenceCacheSchema.js';
import { NODE_DELETED_AT_INDEX_RETIREMENT, NODE_IMPORT_FINGERPRINT_INDEX_SCHEMA } from './coreIndexSchemaStatements.js';
import { migrateCurrentParentOrders } from './currentParentOrderMigration.js';
import { migrateCycleFlow } from './cycleFlowMigration.js';
import { migrateDailyFlowLocalApplications } from './dailyFlowLocalApplicationMigration.js';
import { migrateDailyFlowReadiness } from './dailyFlowReadinessMigration.js';
import { migrateDailyFlow } from './dailyFlowSchema.js';
import { migrateDailyFlowSyncMerge } from './dailyFlowSyncMergeMigration.js';
import { migrateDailyFlowSync } from './dailyFlowSyncSchema.js';
import { migrateDailyFlowTables } from './dailyFlowTableMigration.js';
import { migrateExternalDocumentReadIndexes } from './externalDocumentReadIndexes.js';
import { migrateExternalFolderDisplayPaths } from './externalFolderDisplayPathMigration.js';
import { migrateExternalSearchQueue } from './externalSearchQueueSchema.js';
import { migrateForegroundSources, retireForegroundIdentityTriggers } from './foregroundSourceMigration.js';
import { INVALIDATE_ALL_SYNC_DIGESTS, INVALIDATE_UNREADY_SYNC_DIGESTS, migrateFramedSyncDigests } from './framedSyncDigestSchema.js';
import { migrateFramedSyncInventoryLookups } from './framedSyncInventoryLookupMigration.js';
import { reinstallNodeHistoryInventoryUpdates } from './framedSyncInventorySchema.js';
import { migrateNodeFrontmatter } from './frontmatterMigration.js';
import { migrateFsrs7 } from './fsrs7Migration.js';
import { migrateImportLookupIndexes } from './importLookupIndexes.js';
import { migrateIndependentImportHistoryInventory } from './independentImportHistoryInventoryMigration.js';
import { migrateIndependentTopicAlternatives } from './independentTopicAlternativesMigration.js';
import { migrateInitialReviewSchedule } from './initialReviewScheduleMigration.js';
import { retireLegacySyncState } from './legacySyncRetirement.js';
import { migrateLocalDerivedIndexes } from './localDerivedIndexMigration.js';
import { migrateManagedExternalFolderRecords } from './managedExternalFolderRecordMigration.js';
import { migrateMissingCurrentVersionInventory } from './missingCurrentVersionInventoryMigration.js';
import { migrateNodeChildInventory } from './nodeChildInventoryMigration.js';
import { migrateNodeHistoryState } from './nodeHistoryStateMigration.js';
import { migrateMaterialFlowInvalidation, migrateParentOrderInvalidation } from './nodeInvalidationMigration.js';
import { retireNodePositions } from './nodePositionRetirementMigration.js';
import { RETIRE_COVERED_NODE_CHILD_STATE } from './nodeTombstoneStateRetirementMigration.js';
import { addColumnIfMissing } from './numberedMigrationHelpers.js';
import type { NumberedSchemaMigration } from './numberedMigrations.js';
import { migrateParentChildOrderMembers } from './parentChildOrderMembers.js';
import { migratePdfAttachmentNodeIndex } from './pdfAttachmentNodeIndex.js';
import { migratePdfTextArtifacts } from './pdfTextArtifactMigration.js';
import { READING_RESUME_SCHEMA } from './readingResumeSchema.js';
import { retireParentOrderProjection } from './retireParentOrderProjectionMigration.js';
import { LEGACY_REVIEW_CALENDAR_INDEX } from './reviewCalendarLegacyIndex.js';
import { migrateReviewLog } from './reviewLogMigration.js';
import { retireReviewStateSync } from './reviewStateSyncRetirement.js';
import { migrateStoredImportLocatorKeys } from './storedImportLocatorSchema.js';
import { migrateStoredSourceSearchRetirement } from './storedSourceSearchRetirement.js';
import { migrateTextBodyOwnership } from './textBodyOwnershipMigration.js';
import { migrateTopicHistoryRetirement } from './topicHistoryRetirementMigration.js';
import { migrateWatchedHistoryPathIndex } from './watchedHistoryPathIndex.js';
import { WEB_DAV_RELAY_REVIEW_SEQUENCE_SCHEMA } from './webDavRelayReviewSequence.js';

export const SYNC_MODEL_SCHEMA_MIGRATIONS: NumberedSchemaMigration[] = [
  { version: 150, migrate: migrateTextBodyOwnership },
  { version: 151, migrate: migrateNodeHistoryState },
  { version: 152, migrate: migrateCurrentParentOrders },
  { version: 153, migrate: retireLegacySyncState },
  { version: 154, migrate: migrateTopicHistoryRetirement },
  { version: 155, migrate: retireNodePositions },
  { version: 156, migrate: migrateNodeChildInventory },
  { version: 157, migrate: migrateFramedSyncDigests },
  { version: 158, migrate: migrateForegroundSources },
  { version: 159, migrate: migratePdfTextArtifacts },
  { version: 160, migrate: retireForegroundIdentityTriggers },
  { version: 161, migrate: migrateMissingCurrentVersionInventory },
  { version: 162, migrate: db => { db.exec(INVALIDATE_UNREADY_SYNC_DIGESTS); } },
  { version: 163, migrate: db => addColumnIfMissing(db,
    'node_version_local_origins', 'content_edit_image_input_hash', 'TEXT') },
  { version: 164, migrate: migrateAttachmentDemands },
  { version: 165, migrate: migrateExternalFolderDisplayPaths },
  { version: 166, migrate: migrateMissingCurrentVersionInventory },
  { version: 167, migrate: db => { db.exec(INVALIDATE_ALL_SYNC_DIGESTS); } },
  { version: 168, migrate: migrateFramedSyncInventoryLookups },
  { version: 169, migrate: migrateParentChildOrderMembers },
  /** Reinstalls the inventory triggers without the ones on `nodes`. */
  { version: 170, migrate: migrateFramedSyncInventoryLookups },
  { version: 171, migrate: retireAttachmentInventory },
  { version: 172, migrate: migrateReviewLog },
  { version: 173, migrate: retireReviewStateSync },
  { version: 174, migrate: migrateInitialReviewSchedule },
  { version: 175, migrate: migrateDailyFlow },
  { version: 176, migrate: migrateCycleFlow },
  { version: 177, migrate: migrateDailyFlowSync },
  { version: 178, migrate: migrateDailyFlowSyncMerge },
  { version: 179, migrate: migrateDailyFlowTables },
  { version: 180, migrate: migrateAttachmentReferenceCache },
  { version: 181, migrate: migrateDailyFlowLocalApplications },
  { version: 182, migrate: migrateParentOrderInvalidation },
  { version: 183, migrate: migrateMaterialFlowInvalidation },
  { version: 184, migrate: migrateFsrs7 },
  { version: 185, migrate: migrateIndependentTopicAlternatives },
  { version: 186, migrate: db => db.exec("DELETE FROM workspace_meta WHERE key >= 'dive:' AND key < 'dive;'") },
  { version: 187, migrate: db => {
    for (const sql of WEB_DAV_RELAY_REVIEW_SEQUENCE_SCHEMA) db.exec(sql);
  } },
  { version: 188, migrate: db => addColumnIfMissing(db, 'node_view_state', 'reading_offset', 'INTEGER') },
  { version: 189, migrate: db => db.exec(READING_RESUME_SCHEMA) },
  // Keep the version readable for development libraries that opened the import preview prototype.
  { version: 190, migrate: () => {} },
  { version: 191, migrate: retireParentOrderProjection },
  { version: 192, migrate: db => {
    for (const sql of reinstallNodeHistoryInventoryUpdates()) db.exec(sql);
  } },
  { version: 193, migrate: db => db.exec(INVALIDATE_ALL_SYNC_DIGESTS) },
  { version: 194, migrate: db => {
    for (const sql of RETIRE_COVERED_NODE_CHILD_STATE) db.exec(sql);
  } },
  { version: 195, migrate: migrateIndependentImportHistoryInventory },
  { version: 196, migrate: migrateDailyFlowReadiness },
  { version: 197, migrate: db => {
    for (const sql of NODE_IMPORT_FINGERPRINT_INDEX_SCHEMA) db.exec(sql);
  } },
  { version: 198, migrate: migratePdfAttachmentNodeIndex },
  { version: 199, migrate: migrateWatchedHistoryPathIndex },
  { version: 200, migrate: db => db.exec(LEGACY_REVIEW_CALENDAR_INDEX) },
  { version: 201, migrate: migrateStoredImportLocatorKeys },
  { version: 202, migrate: db => addColumnIfMissing(db, 'nodes', 'enforce_priority', 'INTEGER') },
  { version: 203, migrate: db => addColumnIfMissing(db, 'node_reading', 'history_order_at', 'TEXT') },
  { version: 204, migrate: db => db.exec(NODE_DELETED_AT_INDEX_RETIREMENT) },
  { version: 205, migrate: migrateLocalDerivedIndexes },
  // Marks libraries whose stored inline images were moved into attachments by the desktop data upgrade.
  { version: 206, migrate: () => {} },
  { version: 207, migrate: migrateManagedExternalFolderRecords },
  { version: 208, migrate: migrateExternalSearchQueue },
  { version: 209, migrate: migrateExternalDocumentReadIndexes },
  { version: 210, migrate: migrateStoredSourceSearchRetirement },
  { version: 211, migrate: migrateImportLookupIndexes },
  { version: 212, migrate: migrateFeedSubscriptions },
  { version: 213, migrate: migrateFeedSubscriptionManagement },
  { version: 214, migrate: migrateFeedSubscriptionFullText },
  { version: 215, migrate: migrateFeedSubscriptionLocalOnly },
  { version: 216, migrate: migrateFeedGapEvents },
  { version: 217, migrate: migrateFeedAllowPrivateNetworkSetting },
  // Images with a bracketed label are now read as references.
  { version: 218, migrate: resetAttachmentReferenceCache },
  // Leading YAML moves into its own node field; this step only adds the empty column.
  { version: 219, migrate: db => addColumnIfMissing(db, 'nodes', 'frontmatter', 'TEXT') },
  // Moves the leading YAML of every node into that field as one deterministic successor version.
  { version: 220, migrate: db => { migrateNodeFrontmatter(db); } }
];

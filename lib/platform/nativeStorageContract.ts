import type { NodeKind } from '../core/nodes/nodeKind.js';
import type { NodeLearningSummary } from '../core/nodes/nodeLearningSummary.js';
import type { VirtualNodeFilter } from '../core/nodes/virtualNodeFilter.js';
import type { UnifiedPushQueueRules } from '../core/review/unifiedPushQueueRules.js';

import type { AttachmentResourceDescription } from './attachmentResource.js';
import type { NativeSchedulerCard } from './nativeContract.js';
import type { NativeNodeOpenStateResult } from './nativeNodeOpenStateContract.js';
import type { NativeWorkspaceReadingProfile } from './nativeReadingContract.js';
import type { NativeWorkspaceAnchorLink, NativeWorkspaceImageRegionGroup } from './nativeWorkspaceNodeContract.js';
export type * from './nativeReadingProgressContract.js';

export interface NativeWorkspaceReviewProfile {
  due: string;
  lastReviewAt: string | null;
  state: 0 | 1 | 2 | 3;
  stability: number;
  stabilityFast?: number | undefined;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
}

export interface NativeWorkspaceNodeSnapshot {
  attachments?: Array<{
    availability?: AttachmentResourceDescription['availability'];
    attachmentId: string;
    contentHash?: string;
    libraryScope?: string;
    mimeType: string | null;
    originalName: string | null;
    role: string;
    storageKey?: string;
  }>;
  authorText?: string | null;
  id: string;
  parentNodeId: string | null;
  kind: NodeKind;
  priority?: number | null;
  enforcePriority?: boolean | null;
  desiredRetention?: number | null;
  enableShortTerm?: boolean | null;
  sequentialReadingEnabled?: boolean | null;
  shelvedAt?: string | null;
  initialReviewDue?: string | null;
  manualChildOrder?: string[] | null;
  collections?: string[];
  title: string;
  isTitleManual: boolean;
  hideTitleHeading?: boolean;
  hasContent?: boolean;
  hasReveal?: boolean;
  openingText?: string | null;
  content: string;
  currentVersionId?: string | null;
  virtualFilter?: VirtualNodeFilter | null;
  reveal: string | null;
  anchorLink: NativeWorkspaceAnchorLink | null;
  imageRegions?: NativeWorkspaceImageRegionGroup[] | null;
  imageSources?: Record<string, string> | null;
  importContentFingerprint?: string | null;
  importSourceFingerprint?: string | null;
  reading: NativeWorkspaceReadingProfile | null;
  learningSummary?: NodeLearningSummary;
  review: NativeWorkspaceReviewProfile | null;
  createdAt: string;
  deletedAt?: string | null;
  updatedAt: string;
}

export interface NativeWorkspaceListNodeSnapshot extends Omit<NativeWorkspaceNodeSnapshot, 'reading' | 'review'> {
  reading?: NativeWorkspaceReadingProfile | null;
  review?: NativeWorkspaceReviewProfile | null;
}

export interface NativeWorkspaceSnapshot {
  activeNodeId: string | null;
  libraryScope?: string;
  nodeOpenStateById?: Record<string, NativeNodeOpenStateResult>;
  nodeOrder: string[];
  nodesById: Record<string, NativeWorkspaceListNodeSnapshot>;
  trashedNodeDeletedAtById?: Record<string, string>;
  trashedNodeIds: string[];
}

export interface NativeWorkspaceNodeDocument {
  content: string;
  currentVersionId?: string | null;
  hideTitleHeading: boolean;
  kind: NodeKind;
  imageRegions?: NativeWorkspaceImageRegionGroup[] | null;
  imageSources?: Record<string, string> | null;
  nodeId: string;
  virtualFilter?: VirtualNodeFilter | null;
  reveal: string | null;
}

export interface NativeWorkspaceBacklink {
  source_node_id: string;
  source_title: string;
  context: string;
  match_count: number;
}

export type { NativeWorkspaceSearchResult } from './nativeSearchContract.js';

export type {
  NativeExternalSearchAttachmentMode,
  NativeExternalSearchBrowseEntry,
  NativeExternalSearchFolder,
  NativeExternalSearchPreview
} from './nativeExternalSearchContract.js';
export type * from './nativeSyncContract.js';
export type { NativeWorkspaceReadingProfile } from './nativeReadingContract.js';
export type {
  NativeWorkspaceAnchorLink,
  NativeWorkspaceImageRegion,
  NativeWorkspaceImageRegionGroup
} from './nativeWorkspaceNodeContract.js';

export interface NativeImportLocalImageAttachmentArgs {
  nodeId: string;
  sourcePath: string;
}

export interface NativeImportClipboardImageAttachmentArgs {
  bytesBase64: string;
  mimeType: string;
  nodeId: string;
  originalName?: string;
}

export interface NativeImportRemoteImageAttachmentArgs {
  refresh?: boolean;
  recoverStorageKey?: string;
  expectedContent?: string;
  nodeId: string;
  sourceOrigin?: string | null;
  sourceUrl: string;
}

export type NativeImportLocalImageAttachmentErrorCode =
  | 'node_not_found'
  | 'download_failed'
  | 'source_not_found'
  | 'source_read_failed'
  | 'storage_write_failed'
  | 'unsupported_format';

export type NativeImportLocalImageAttachmentResult =
  | {
      status: 'imported';
      recovered_content?: string;
      attachment_id: string;
      attachment_record: 'created' | 'reused';
      created_at: string;
      hash: string;
      mime_type: string;
      original_name: string;
      size_bytes: number;
      storage_key: string;
      stored_file: 'created' | 'reused';
    }
  | {
      status: 'error';
      error_code: NativeImportLocalImageAttachmentErrorCode;
      message: string;
      source_path: string;
    };

export interface NativeReviewSchedulerSettings {
  algorithm: string;
  desiredRetention: number;
  maximumIntervalDays: number;
  newDayStartsAtHour: number;
  newItemLoadBalancingDays: number;
  enableShortTerm: boolean;
  readingLaterDays?: number;
  pushQueue: UnifiedPushQueueRules;
  updatedAt: string;
}

export interface NativeNodeSnapshotArgs {
  currentVersionId?: string | null;
  nodeId: string;
  parentNodeId: string | null;
  kind: NodeKind;
  priority?: number | null;
  enforcePriority?: boolean | null;
  desiredRetention?: number | null;
  enableShortTerm?: boolean | null;
  sequentialReadingEnabled?: boolean | null;
  shelvedAt?: string | null;
  manualChildOrder?: string[] | null;
  title: string;
  isTitleManual: boolean;
  hideTitleHeading?: boolean;
  content: string;
  virtualFilter?: VirtualNodeFilter | null;
  reveal: string | null;
  /** Stored leading-YAML field; present on results that report it, null when the node has none. */
  frontmatter?: string | null;
  anchorLink: NativeWorkspaceAnchorLink | null;
  imageRegions?: NativeWorkspaceImageRegionGroup[] | null;
  imageSources?: Record<string, string> | null;
  reading?: NativeWorkspaceReadingProfile | null;
  review?: NativeWorkspaceReviewProfile | null;
  position: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface NativeNodeAnchorLocatorUpdateArgs {
  nodeId: string;
  anchorLink: NativeWorkspaceAnchorLink;
  updatedAt: string;
}

export interface NativeApplyReviewGradeArgs {
  opId?: string;
  nodeId: string;
  grade: 1 | 2 | 3 | 4;
  reviewedAt: string;
  schedulerVersion: string;
  cardBefore: NativeSchedulerCard;
  cardAfter: NativeSchedulerCard;
}

export interface NativeMergeReadwiseTopicHighlightsResult {
  merged_highlight_count: number;
  node_id: string;
  status: 'error' | 'merged' | 'noop';
}

export interface NativeRelearnNodeArgs {
  nodeId: string;
}

export interface NativeResetImportDataResult {
  clearedImportRunCount: number;
  clearedImportSourceCount: number;
  clearedKeepImportItemCount: number;
  deletedNodeCount: number;
  deletedRootNodeCount: number;
}

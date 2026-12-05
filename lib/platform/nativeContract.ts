import type { WorkspaceListProjection } from '../core/database/workspaceListProjection.js';
import type { Dive } from '../core/nodes/dive.js';
import type { DiveTarget } from '../core/nodes/diveTarget.js';
import type { SchedulerCard } from '../core/review/types.js';

import type { NativeAideStorageCommandMap } from './nativeAideStorageContract.js';
import type { NativeAssistantCommandMap } from './nativeAssistantContract.js';
import type { NativeBackupSearchCommandMap } from './nativeBackupSearchContract.js';
import { NATIVE_COMMANDS } from './nativeCommands.js';
import type { NativeCssSnippetCommandMap } from './nativeCssSnippetCommandMap.js';
import type { NativeDailyFlowCommandMap } from './nativeDailyFlowContract.js';
import type { NativeDatabaseUpgradeCommandMap } from './nativeDatabaseUpgradeContract.js';
import type { NativeDiscoursePublishCommandMap } from './nativeDiscoursePublishContract.js';
import type { NativeDisplayScaleCommandMap } from './nativeDisplayScaleContract.js';
import type { NativeEditorOperationHistoryCommandMap } from './nativeEditorOperationHistoryContract.js';
import type { NativeExternalSearchCommandMap } from './nativeExternalSearchCommandMap.js';
import type { NativeFoliolePublishCommandMap } from './nativeFoliolePublishContract.js';
import type { ForegroundTimeHistoryArgs, ForegroundTimeHistory } from './nativeForegroundTimeContract.js';
import type { NativeGuidedSampleCommandMap } from './nativeGuidedSampleContract.js';
import type { NativeImportCommandMap } from './nativeImportCommandMap.js';
import type { NativeInitialLibrarySetupCommandMap } from './nativeInitialLibrarySetupContract.js';
import type { NativeInvokeTuple } from './nativeInvokeTypes.js';
import type { NativeLocalFileCommandMap } from './nativeLocalFileCommandMap.js';
import type { NativeMoveCommandMap } from './nativeMoveCommandMap.js';
import type { NativeNodeCreationMutationSpec, NativeNodeSnapshotBatchMutationSpec, NativeNodeSnapshotMutationSpec, NativePdfImageExcerptCreationMutationSpec, NativeSplitTopicMutationSpec, NativeSplitTopicPreview } from './nativeNodeMutationContract.js';
import type { NativeNodeOpenStateResult, NativeSaveNodeOpenStateArgs } from './nativeNodeOpenStateContract.js';
import type { NativeSaveNodeReadingStateArgs } from './nativeNodeReadingStateContract.js';
import type { NativeSaveNodeReviewStateArgs } from './nativeNodeReviewStateContract.js';
import type { NativePdfDocumentSearchCommandMap } from './nativePdfDocumentSearchContract.js';
import type { NativeReadingResumeContext } from './nativeReadingProgressContract.js';
import type { NativeReadwiseCommandMap } from './nativeReadwiseCommandMap.js';
import type { NativeReminderCommandMap } from './nativeReminderContract.js';
import type { NativeRemoteImageCommandMap } from './nativeRemoteImageCommandMap.js';
import type { NativeReviewCalendar, NativeReviewCalendarArgs } from './nativeReviewCalendarContract.js';
import type { NativeReviewTrainingCommandMap } from './nativeReviewTrainingContract.js';
import type { NativeSearchIndexCommandMap } from './nativeSearchIndexCommandMap.js';
import type { NativeSplitTopicPreferencesCommandMap } from './nativeSplitTopicPreferencesContract.js';
import type {
  NativeApplyReviewGradeArgs, NativeImportClipboardImageAttachmentArgs, NativeImportLocalImageAttachmentArgs,
  NativeImportRemoteImageAttachmentArgs, NativeImportLocalImageAttachmentResult,
  NativeRelearnNodeArgs, NativeReadingProgressSnapshot,
  NativeResetImportDataResult,
  NativeReviewSchedulerSettings,
  NativeWorkspaceBacklink,
  NativeSaveReadingProgressArgs,
  NativeWorkspaceNodeDocument,
  NativeWorkspaceSearchResult,
  NativeWorkspaceSnapshot
} from './nativeStorageContract.js';
import type { NativeSyncCommandMap } from './nativeSyncCommandMap.js';
import type { NativeTrashCommandMap } from './nativeTrashCommandMap.js';
import type { NativeDesktopUpdateCommandMap } from './nativeUpdateContract.js';
import type { NativeUtilityCommandMap } from './nativeUtilityCommandMap.js';
import type { NativeAttachmentResourceResolution, NativeReviewGradeArgs, NativeReviewGradeResult, NativeReviewPreviewArgs, NativeReviewPreviewResult } from './nativeUtilityContract.js';
import type { NativeWordPressPublishCommandMap } from './nativeWordPressPublishContract.js';
import type { PdfDocumentPreference } from './pdfDocumentPreference.js';
export type * from './nativeStorageContract.js'; export type * from './nativeDiscoursePublishContract.js'; export type * from './nativeImportContract.js'; export type * from './nativeLocalFileCommandMap.js'; export type * from './nativeNodeMutationContract.js'; export type * from './nativeSplitTopicPreferencesContract.js';
export type * from './nativeFoliolePublishContract.js';
export type * from './nativeReadwiseContract.js'; export type * from './nativeUtilityContract.js'; export type * from './nativeWordPressPublishContract.js';
export type * from './nativeReadwiseApiConnectionContract.js';
export type * from './nativeReadwiseApiImportContract.js';
export type * from './nativeSourceDispositionContract.js';
export type * from './nativeDatabaseCompactionContract.js';
export type * from './nativeInitialLibrarySetupContract.js';
export type * from './nativeNodeOpenStateContract.js';
export type * from './nativeAideStorageContract.js';
export type * from './nativeAssistantImageContract.js';
export type * from './nativeAssistantModelSettingsContract.js';
export type * from './nativeBackupSearchContract.js';

export type NativeCommandMap = NativeReminderCommandMap & NativeDailyFlowCommandMap & NativeReviewTrainingCommandMap & NativeAssistantCommandMap & NativeAideStorageCommandMap & NativeBackupSearchCommandMap & NativeDesktopUpdateCommandMap & NativeDisplayScaleCommandMap & NativeEditorOperationHistoryCommandMap & NativeUtilityCommandMap & NativeReadwiseCommandMap & NativeExternalSearchCommandMap & NativeFoliolePublishCommandMap & NativeDiscoursePublishCommandMap & NativeWordPressPublishCommandMap & NativeLocalFileCommandMap & NativeCssSnippetCommandMap & NativeSearchIndexCommandMap & NativeSyncCommandMap & NativeImportCommandMap & NativeGuidedSampleCommandMap & NativeInitialLibrarySetupCommandMap & NativeDatabaseUpgradeCommandMap & NativeRemoteImageCommandMap & NativeMoveCommandMap & NativeTrashCommandMap & NativeSplitTopicPreferencesCommandMap & NativePdfDocumentSearchCommandMap & {
  [NATIVE_COMMANDS.bootReport]: {
    args: {
      stage: string;
      payload?: unknown;
    };
    result: null;
  };
  [NATIVE_COMMANDS.importClipboardImageAttachment]: {
    args: NativeImportClipboardImageAttachmentArgs;
    result: NativeImportLocalImageAttachmentResult;
  };
  [NATIVE_COMMANDS.importLocalImageAttachment]: {
    args: NativeImportLocalImageAttachmentArgs;
    result: NativeImportLocalImageAttachmentResult;
  };
  [NATIVE_COMMANDS.importRemoteImageAttachment]: {
    args: NativeImportRemoteImageAttachmentArgs;
    result: NativeImportLocalImageAttachmentResult;
  };
  [NATIVE_COMMANDS.resolveAttachmentResource]: {
    args: {
      storage_key: string;
    };
    result: NativeAttachmentResourceResolution;
  };
  [NATIVE_COMMANDS.reviewGrade]: {
    args: NativeReviewGradeArgs;
    result: NativeReviewGradeResult;
  };
  [NATIVE_COMMANDS.reviewPreview]: {
    args: NativeReviewPreviewArgs;
    result: NativeReviewPreviewResult;
  };
  [NATIVE_COMMANDS.loadNodeLearning]: {
    args: { nodeIds: string[]; libraryScope: string };
    result: import('../core/database/workspaceNodeLearning.js').WorkspaceNodeLearning[];
  };
  [NATIVE_COMMANDS.loadWorkspaceListProjection]: {
    args: { nodeIds: string[]; ancestorNodeIds?: string[]; structure: boolean; structureNodeIds?: string[]; libraryScope: string };
    result: WorkspaceListProjection;
  };
  [NATIVE_COMMANDS.loadWorkspaceListSnapshot]: {
    args: { includePdfOpenings?: boolean } | undefined;
    result: NativeWorkspaceSnapshot;
  };
  [NATIVE_COMMANDS.loadNodeDocument]: {
    args: { nodeId: string };
    result: NativeWorkspaceNodeDocument | null;
  };
  [NATIVE_COMMANDS.retainNodeEditorBase]: {
    args: { holdId: string; nodeId: string; versionId: string };
    result: { retained: true };
  };
  [NATIVE_COMMANDS.setNodeContentEditingSession]: {
    args: { action: 'begin' | 'end'; libraryScope: string; nodeId: string; sessionId: string };
    result: { changed: boolean };
  };
  [NATIVE_COMMANDS.releaseNodeEditorBase]: {
    args: { holdId: string; nodeId: string };
    result: { released: true };
  };
  [NATIVE_COMMANDS.loadNodeBacklinks]: {
    args: { node_id: string };
    result: NativeWorkspaceBacklink[];
  };
  [NATIVE_COMMANDS.searchWorkspace]: {
    args: { query: string };
    result: { aliasSpellings: Array<{ key: string; label: string }>; hasMore: boolean; results: NativeWorkspaceSearchResult[]; revision: number; snapshotId: string };
  };
  [NATIVE_COMMANDS.loadWorkspaceSearchBatch]: {
    args: { offset: number; snapshotId: string; spelling?: string | null };
    result: { hasMore: boolean; results: NativeWorkspaceSearchResult[] };
  };
  [NATIVE_COMMANDS.releaseWorkspaceSearch]: {
    args: { snapshotId: string };
    result: null;
  };
  [NATIVE_COMMANDS.loadWorkspaceSnapshot]: {
    args: undefined;
    result: NativeWorkspaceSnapshot;
  };
  [NATIVE_COMMANDS.listDives]: { args: undefined; result: Dive[] };
  [NATIVE_COMMANDS.loadDiveTarget]: { args: { diveId: string }; result: DiveTarget | null };
  [NATIVE_COMMANDS.saveDiveTarget]: { args: { diveId: string; target: DiveTarget | null }; result: DiveTarget | null };
  [NATIVE_COMMANDS.createDive]: { args: { title: string; sourceIds: readonly string[] }; result: Dive };
  [NATIVE_COMMANDS.renameDive]: { args: { diveId: string; title: string }; result: Dive };
  [NATIVE_COMMANDS.addDiveSources]: { args: { diveId: string; sourceIds: readonly string[] }; result: Dive };
  [NATIVE_COMMANDS.removeDiveSource]: { args: { diveId: string; sourceId: string }; result: Dive };
  [NATIVE_COMMANDS.convertDiveDirectory]: {
    args: { nodeId: string; target: 'dive' | 'index'; matchedTopics?: { filter: string; ids: readonly string[] } };
    result: string;
  };
  [NATIVE_COMMANDS.loadAppSettingsState]: {
    args: undefined;
    result: Record<string, string>;
  };
  [NATIVE_COMMANDS.loadSystemColorMode]: {
    args: undefined;
    result: 'dark' | 'light';
  };
  [NATIVE_COMMANDS.saveAppSettingsState]: {
    args: { settings: Record<string, string> } | { pdfPreference: PdfDocumentPreference };
    result: null;
  };
  [NATIVE_COMMANDS.saveLoginItemSettings]: {
    args: { enabled: boolean };
    result: {
      enabled: boolean;
      effective: boolean;
      supported: boolean;
    };
  };
  [NATIVE_COMMANDS.loadReviewSchedulerSettings]: {
    args: undefined;
    result: NativeReviewSchedulerSettings;
  };
  [NATIVE_COMMANDS.saveReviewSchedulerSettings]: {
    args: { settings: NativeReviewSchedulerSettings };
    result: NativeReviewSchedulerSettings;
  };
  [NATIVE_COMMANDS.loadReadingProgress]: {
    args: undefined;
    result: NativeReadingProgressSnapshot;
  };
  [NATIVE_COMMANDS.loadReadingResume]: {
    args: { nodeId: string; pdfAttachmentId?: string };
    result: NativeReadingResumeContext | null;
  };
  [NATIVE_COMMANDS.saveReadingProgress]: {
    args: NativeSaveReadingProgressArgs;
    result: null;
  };
  [NATIVE_COMMANDS.saveNodeOpenState]: {
    args: NativeSaveNodeOpenStateArgs;
    result: NativeNodeOpenStateResult;
  };
  [NATIVE_COMMANDS.saveNodeReadingState]: {
    args: NativeSaveNodeReadingStateArgs;
    result: null;
  };
  [NATIVE_COMMANDS.loadForegroundTimeHistory]: {
    args: ForegroundTimeHistoryArgs;
    result: ForegroundTimeHistory;
  };
  [NATIVE_COMMANDS.loadReviewCalendarHistory]: {
    args: NativeReviewCalendarArgs;
    result: NativeReviewCalendar;
  };
  [NATIVE_COMMANDS.saveNodeReviewState]: {
    args: NativeSaveNodeReviewStateArgs;
    result: SchedulerCard | null;
  };
  [NATIVE_COMMANDS.resetImportData]: {
    args: undefined;
    result: NativeResetImportDataResult;
  };
  [NATIVE_COMMANDS.createFolder]: NativeNodeCreationMutationSpec;
  [NATIVE_COMMANDS.createTopic]: NativeNodeCreationMutationSpec;
  [NATIVE_COMMANDS.createPdfImageExcerpt]: NativePdfImageExcerptCreationMutationSpec;
  [NATIVE_COMMANDS.splitTopic]: NativeSplitTopicMutationSpec;
  [NATIVE_COMMANDS.loadSplitTopicPreview]: { args: { sourceNodeId: string }; result: NativeSplitTopicPreview | null };
  [NATIVE_COMMANDS.createItem]: NativeNodeCreationMutationSpec;
  [NATIVE_COMMANDS.updateNodeContent]: NativeNodeSnapshotMutationSpec;
  [NATIVE_COMMANDS.updateNodeContentWithAnchors]: NativeNodeSnapshotBatchMutationSpec;
  [NATIVE_COMMANDS.updateNodeReveal]: NativeNodeSnapshotMutationSpec;
  [NATIVE_COMMANDS.flushDirtyNodeSyncVersions]: {
    args: undefined;
    result: string[];
  };
  [NATIVE_COMMANDS.relearnNode]: {
    args: NativeRelearnNodeArgs;
    result: null;
  };
  [NATIVE_COMMANDS.replaceNodeOrder]: {
    args: { nodeIds: string[] };
    result: null;
  };
  [NATIVE_COMMANDS.applyReviewGrade]: {
    args: NativeApplyReviewGradeArgs;
    result: SchedulerCard | null;
  };
};
export type NativeCommandName = keyof NativeCommandMap;
export type NativeCommandArgs<T extends NativeCommandName> = NativeCommandMap[T]['args'];
export type NativeCommandResult<T extends NativeCommandName> = NativeCommandMap[T]['result'];
export type NativeInvokeRequest<T extends NativeCommandName = NativeCommandName> = import('./nativeInvokeTypes.js').NativeInvokeRequest<NativeCommandMap, T>;
export interface NativeInvoke {
  <T extends NativeCommandName>(command: T, ...args: NativeInvokeTuple<NativeCommandMap, T>): Promise<NativeCommandResult<T>>;
  (command: string, args?: Record<string, unknown>): Promise<unknown>;
}

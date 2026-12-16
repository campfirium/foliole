import type { ArticleTargetSettings } from './articleTarget.js';
import type { AttachmentMaintenanceRequest, AttachmentMaintenanceResult } from './attachmentMaintenanceContract.js';
import type { BackupRestoreSyncChoice, BackupRestoreSyncPreview } from './backupRestoreSyncContract.js';
import type { NativeAttachmentListCommandMap } from './nativeAttachmentListContract.js';
import { NATIVE_COMMANDS } from './nativeCommands.js';
import type { NativeDatabaseCompactionResult, NativeDatabaseSpaceStatus } from './nativeDatabaseCompactionContract.js';
import type { NativeDatabaseMaintenanceStatus } from './nativeDatabaseMaintenanceContract.js';
import type { NativeLibraryMergeArgs, NativeLibraryMergeResult, NativeLibraryMergeSource } from './nativeLibraryMergeContract.js';
import type { NativePdfCompressCommandMap } from './nativePdfCompressContract.js';
import type {
  NativeExportSourceDispositionResult,
  NativeImportSourceDispositionResult,
  NativeSourceDispositionRestoreResult,
  NativeSourceDispositionSummary
} from './nativeSourceDispositionContract.js';
import type {
  NativeBackupRetentionStatus,
  NativeExtraBackupStatus,
  NativeBackupSettings,
  NativeClearLinkPanelBrowsingDataResult,
  NativeCopyAttachmentImageResult,
  NativeCopyDiagnosticReportResult,
  NativeSupportLogAction,
  NativeSupportLogState,
  NativeExportAttachmentImageResult,
  NativeExportNodePdfResult,
  NativeExportCurrentArticleMirrorResult,
  NativeLibraryPaths,
  NativeMirrorAttachmentLinkRebuildResult,
  NativeMirrorOutputRebuildResult,
  NativePerformanceMemorySnapshot,
  NativeResolvedAppPaths,
  NativeReadingPositionTraceLogAppendArgs,
  NativeSystemFontCatalog,
  NativeSqliteBackupEntry,
  NativeSqliteBackupResult,
  NativeSqliteRestoreResult,
  NativeUpdateLibraryPathSettingArgs
} from './nativeUtilityContract.js';
import type { NativeWindowControlCommandMap } from './nativeWindowControlCommandMap.js';
import type { SupportRecordingEntry } from './supportRecordingEntry.js';

export type NativeUtilityCommandMap = NativeWindowControlCommandMap & NativePdfCompressCommandMap & NativeAttachmentListCommandMap & {
  [NATIVE_COMMANDS.maintainAttachments]: { args: AttachmentMaintenanceRequest; result: AttachmentMaintenanceResult };
  [NATIVE_COMMANDS.folioleCliInstall]: {
    args: { action: 'install' | 'remove' | 'repair' | 'status' };
    result: NativeFolioleCliInstallState;
  };
  [NATIVE_COMMANDS.appGetVersion]: {
    args: undefined;
    result: string;
  };
  [NATIVE_COMMANDS.appendReadingPositionTraceLog]: {
    args: NativeReadingPositionTraceLogAppendArgs;
    result: string;
  };
  [NATIVE_COMMANDS.listSystemFonts]: {
    args: undefined;
    result: NativeSystemFontCatalog;
  };
  [NATIVE_COMMANDS.loadDesktopHostCapabilities]: {
    args: undefined;
    result: {
      globalCapturePermission: 'denied' | 'granted' | 'notRequired' | 'unavailable';
      globalCaptureShortcutLabel: string | null;
      globalCaptureShortcutRegistered: boolean;
      globalCaptureSupported: boolean;
      globalCaptureToastPositionSupported: boolean;
      loginItemSupported: boolean;
    };
  };
  [NATIVE_COMMANDS.loadLoginItemSettings]: {
    args: undefined;
    result: {
      enabled: boolean;
      effective: boolean;
      supported: boolean;
    };
  };
  [NATIVE_COMMANDS.loadArticleTargets]: { args: undefined; result: ArticleTargetSettings };
  [NATIVE_COMMANDS.selectArticleTarget]: { args: { id: string }; result: ArticleTargetSettings };
  [NATIVE_COMMANDS.sendArticleToEdge]: {
    args: { title: string; markdown: string; leafSvg: string; language: string; contentsLabel: string };
    result: null;
  };
  [NATIVE_COMMANDS.openExternalUrl]: {
    args: { url: string };
    result: null;
  };
  [NATIVE_COMMANDS.openLocalPath]: {
    args: { path: string };
    result: null;
  };
  [NATIVE_COMMANDS.openGlobalCaptureAccessibilitySettings]: { args: undefined; result: null };
  [NATIVE_COMMANDS.openImportPermissionSettings]: { args: undefined; result: null };
  [NATIVE_COMMANDS.openWindowsDefaultAppSettings]: { args: undefined; result: null };
  [NATIVE_COMMANDS.openSyncGroupLocalNetworkSettings]: {
    args: undefined;
    result: null;
  };
  [NATIVE_COMMANDS.openImportRoot]: {
    args: undefined;
    result: null;
  };
  [NATIVE_COMMANDS.resolveAppPaths]: {
    args: undefined;
    result: NativeResolvedAppPaths;
  };
  [NATIVE_COMMANDS.syncAppMenuState]: {
    args: {
      enabledCommandIds: string[];
      shortcutAccelerators?: { accelerator: string; commandId: string }[];
      history?: { undoTitle: string; redoTitle: string; nativeEditing: boolean };
    };
    result: null;
  };
  [NATIVE_COMMANDS.copyAttachmentImageToClipboard]: {
    args: {
      storage_key: string;
      png_base64?: string;
    };
    result: NativeCopyAttachmentImageResult;
  };
  [NATIVE_COMMANDS.exportAttachmentImage]: {
    args: {
      storage_key: string;
      node_id?: string;
    };
    result: NativeExportAttachmentImageResult;
  };
  [NATIVE_COMMANDS.exportNodePdf]: {
    args: { node_id: string };
    result: NativeExportNodePdfResult;
  };
  [NATIVE_COMMANDS.exportCurrentArticleMirror]: {
    args: {
      node_id: string;
    };
    result: NativeExportCurrentArticleMirrorResult;
  };
  [NATIVE_COMMANDS.clearLinkPanelBrowsingData]: {
    args: undefined;
    result: NativeClearLinkPanelBrowsingDataResult;
  };
  [NATIVE_COMMANDS.desktopSupportLog]: {
    args: { action: NativeSupportLogAction } | { action: 'record'; startedAt: number; entry: SupportRecordingEntry };
    result: NativeSupportLogState;
  };
  [NATIVE_COMMANDS.copyDiagnosticReport]: {
    args: { scope?: 'errors' } | undefined;
    result: NativeCopyDiagnosticReportResult;
  };
  [NATIVE_COMMANDS.loadLibraryPathSettings]: {
    args: undefined;
    result: NativeLibraryPaths;
  };
  [NATIVE_COMMANDS.loadDatabaseMaintenanceStatus]: {
    args: undefined;
    result: NativeDatabaseMaintenanceStatus;
  };
  [NATIVE_COMMANDS.loadDatabaseSpaceStatus]: {
    args: undefined;
    result: NativeDatabaseSpaceStatus;
  };
  [NATIVE_COMMANDS.loadBackupSettings]: {
    args: undefined;
    result: NativeBackupSettings;
  };
  [NATIVE_COMMANDS.loadBackupRetentionStatus]: {
    args: undefined;
    result: NativeBackupRetentionStatus;
  };
  [NATIVE_COMMANDS.retryExtraBackupCopy]: {
    args: undefined;
    result: NativeExtraBackupStatus;
  };
  [NATIVE_COMMANDS.loadPerformanceMemorySnapshot]: {
    args: undefined;
    result: NativePerformanceMemorySnapshot;
  };
  [NATIVE_COMMANDS.listSqliteBackups]: {
    args: undefined;
    result: NativeSqliteBackupEntry[];
  };
  [NATIVE_COMMANDS.backupSqliteDatabase]: {
    args: { destinationPath?: string };
    result: NativeSqliteBackupResult;
  };
  [NATIVE_COMMANDS.inspectBackupRestoreSync]: { args: { sourcePath: string }; result: BackupRestoreSyncPreview };
  [NATIVE_COMMANDS.restoreSqliteDatabase]: {
    args: { sourcePath: string; choice?: BackupRestoreSyncChoice };
    result: NativeSqliteRestoreResult;
  };
  [NATIVE_COMMANDS.compactSqliteDatabase]: {
    args: undefined;
    result: NativeDatabaseCompactionResult;
  };
  [NATIVE_COMMANDS.loadSourceDispositionSummary]: {
    args: undefined;
    result: NativeSourceDispositionSummary;
  };
  [NATIVE_COMMANDS.exportSourceDispositions]: {
    args: undefined;
    result: NativeExportSourceDispositionResult;
  };
  [NATIVE_COMMANDS.importSourceDispositions]: {
    args: undefined;
    result: NativeImportSourceDispositionResult;
  };
  [NATIVE_COMMANDS.pickLibraryMergeSource]: {
    args: undefined;
    result: NativeLibraryMergeSource | null;
  };
  [NATIVE_COMMANDS.pickLibraryMergeAttachments]: {
    args: { defaultPath?: string | null };
    result: string | null;
  };
  [NATIVE_COMMANDS.mergeLibrary]: {
    args: NativeLibraryMergeArgs;
    result: NativeLibraryMergeResult;
  };
  [NATIVE_COMMANDS.restoreSourceDispositions]: {
    args: undefined;
    result: NativeSourceDispositionRestoreResult;
  };
  [NATIVE_COMMANDS.resetSourceDispositions]: {
    args: undefined;
    result: NativeSourceDispositionSummary;
  };
  [NATIVE_COMMANDS.rebuildMirrorOutput]: {
    args: undefined;
    result: NativeMirrorOutputRebuildResult;
  };
  [NATIVE_COMMANDS.rebuildMirrorAttachmentLinks]: {
    args: undefined;
    result: NativeMirrorAttachmentLinkRebuildResult;
  };
  [NATIVE_COMMANDS.updateLibraryPathSetting]: {
    args: NativeUpdateLibraryPathSettingArgs;
    result: NativeLibraryPaths;
  };
  [NATIVE_COMMANDS.saveBackupSettings]: {
    args: { settings: NativeBackupSettings };
    result: NativeBackupSettings;
  };
};

export interface NativeFolioleCliInstallState {
  commandPath: string | null;
  error: 'conflict' | 'failed' | null;
  packageManaged: boolean;
  status: 'cancelled' | 'conflict' | 'installed' | 'not_installed' | 'repair_required' | 'unavailable';
}

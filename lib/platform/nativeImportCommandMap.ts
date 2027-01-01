import type { ImportManagerSettings } from '../core/import/importManagerSettings.js';

import { NATIVE_COMMANDS } from './nativeCommands.js';
import type { NativeHighlightImportCommandMap } from './nativeHighlightImportContract.js';
import type {
  NativeDirectoryImportArgs,
  NativeDirectoryImportResult,
  NativeDevReimportCurrentTopicSourceResult,
  NativeImportedTextFile,
  NativeImportOverview,
  NativeNodeSourceDetails,
  NativePdfImportsInventory,
  NativeTextImportArgs,
  NativeTextImportResult,
  NativeKindleClippingsFile,
  NativeUnsupportedImportFile
} from './nativeImportContract.js';
import type { NativeKeepImportPreviewArgs, NativeKeepImportPreviewResult } from './nativeKeepImportContract.js';
import type { NativeKindleImportCommandMap } from './nativeKindleImportContract.js';
import type { NativeRestoreRemovedSourceArgs, NativeRestoreRemovedSourceResult, NativeRemovedSourceDocument, NativeRemovedSourcesResult } from './nativeRemovedSourcesContract.js';
import type { NativeSuperMemoDirectoryUpdate, NativeSuperMemoPreview, NativeSuperMemoPreviewArgs, NativeSuperMemoSource, RememberedSuperMemoSource, SuperMemoMigrationPanel, SuperMemoMigrationSnapshot, SuperMemoSourceLink } from './nativeSuperMemoImportContract.js';
import type {
  NativeWatchedFolderBinding,
  NativeWatchedFolderBindingsState,
  NativeWatchedFolderMatchPreview
} from './nativeWatchedFolderContract.js';

export type NativeImportCommandMap = NativeHighlightImportCommandMap & NativeKindleImportCommandMap & {
  [NATIVE_COMMANDS.pickSuperMemoSource]: { args: undefined; result: string | null };
  [NATIVE_COMMANDS.readSuperMemoSource]: {
    args: { filePath?: string; collectionDirectory?: string | null } | { action: 'restore'; xmlOnly?: boolean } | { action: 'check' | 'reload' } |
      { action: 'remember'; link: SuperMemoSourceLink; formOnly: boolean; snapshot?: SuperMemoMigrationSnapshot; xmlHash?: string } |
      { action: 'rememberPanel'; filePath: string; collectionDirectory: string | null; panel: SuperMemoMigrationPanel; snapshot?: SuperMemoMigrationSnapshot };
    result: NativeSuperMemoSource | null;
  };
  [NATIVE_COMMANDS.getSuperMemoSourceSelection]: { args: { refreshDeletions: true } | undefined; result: RememberedSuperMemoSource | null };
  [NATIVE_COMMANDS.activateSavedSuperMemoSource]: { args: { filePath: string }; result: RememberedSuperMemoSource | null };
  [NATIVE_COMMANDS.clearSuperMemoSourceSelection]: { args: undefined; result: null };
  [NATIVE_COMMANDS.selectSuperMemoCollection]: {
    args: { filePath: string; title: string; candidate?: string };
    result: { directory: string; name: string }[] | null;
  };
  [NATIVE_COMMANDS.listSuperMemoImports]: {
    args: undefined;
    result: { batchId: string; percent: number; imported: number; skipped: number; unresolvedImages: number }[];
  };
  [NATIVE_COMMANDS.previewSuperMemoAdjustment]: {
    args: { batchId: string; percent: number };
    result: { batchId: string; percent: number; updated: number; protectedItems: number };
  };
  [NATIVE_COMMANDS.adjustSuperMemoImport]: {
    args: { batchId: string; percent: number };
    result: { batchId: string; percent: number; updated: number; protectedItems: number };
  };
  [NATIVE_COMMANDS.runSuperMemoImport]: {
    args: NativeSuperMemoPreviewArgs & { percent: number; previewSignature?: string; updateSignature?: string; ruleCorrectionsOnly?: true; withdrawSourceIds?: number[] };
    result: { batchId: string; imported: number; skipped: number; unresolvedImages: number; directoryUpdate?: NativeSuperMemoDirectoryUpdate };
  };
  [NATIVE_COMMANDS.previewSuperMemoImport]: {
    args: NativeSuperMemoPreviewArgs;
    result: NativeSuperMemoPreview;
  };
  [NATIVE_COMMANDS.runTextFileImport]: {
    args: NativeTextImportArgs;
    result: NativeTextImportResult | null;
  };
  [NATIVE_COMMANDS.runClipboardImport]: { args: NativeTextImportArgs; result: NativeTextImportResult | null };
  [NATIVE_COMMANDS.openGlobalCapturePanel]: { args: undefined; result: null };
  [NATIVE_COMMANDS.runDirectoryImport]: {
    args: NativeDirectoryImportArgs;
    result: NativeDirectoryImportResult | null;
  };
  [NATIVE_COMMANDS.previewKeepImportRule]: {
    args: NativeKeepImportPreviewArgs;
    result: NativeKeepImportPreviewResult;
  };
  [NATIVE_COMMANDS.loadNodeSourceDetails]: {
    args: { node_id: string };
    result: NativeNodeSourceDetails | null;
  };
  [NATIVE_COMMANDS.loadNodeSourceUpdatePreview]: {
    args: { node_id: string };
    result: {
      checked_at: string;
      current_content: string;
      incoming_update_id?: string;
      kind?: 'incoming_update' | 'source_update';
      source_node_id: string;
      source_signature?: string;
      updated_content: string;
    } | null;
  };
  [NATIVE_COMMANDS.loadNodeTextAlternativePreview]: {
    args: { node_id: string; alternative_id?: string };
    result: {
      alternatives?: Array<{ id: string; body_blob_hash: string; source_host_name: string; created_at: string; expires_at: string }>;
      alternative_id: string;
      checked_at: string;
      current_content: string;
      current_highlight_count: number;
      kind: 'sync_alternative';
      source_node_id: string;
      updated_content: string;
      updated_highlight_count: number;
    } | null;
  };
  [NATIVE_COMMANDS.dismissNodeTextAlternative]: {
    args: { node_id: string; alternative_id: string };
    result: { alternative_id: string; node_id: string | null; status: 'dismissed' | 'unavailable' };
  };
  [NATIVE_COMMANDS.promoteNodeTextAlternative]: {
    args: { node_id: string; alternative_id: string };
    result: { alternative_id: string; node_id: string | null; status: 'promoted' | 'unavailable' };
  };
  [NATIVE_COMMANDS.acceptIncomingUpdate]: {
    args: { incoming_update_id: string; content: string };
    result: { incoming_update_id: string; node_id: string | null; status: 'accepted' | 'unavailable' };
  };
  [NATIVE_COMMANDS.dismissIncomingUpdate]: {
    args: { incoming_update_id: string };
    result: { incoming_update_id: string; node_id: string | null; status: 'dismissed' | 'unavailable' };
  };
  [NATIVE_COMMANDS.clearWatchedSourceUpdate]: {
    args: { node_id: string; source_signature: string };
    result: { node_id: string; status: 'cleared' | 'unavailable' };
  };
  [NATIVE_COMMANDS.importIncomingUpdateAsNew]: {
    args: { incoming_update_id: string };
    result: { incoming_update_id: string; node_id: string | null; status: 'imported_as_new' | 'unavailable' };
  };
  [NATIVE_COMMANDS.loadImportOverview]: {
    args: undefined;
    result: NativeImportOverview;
  };
  [NATIVE_COMMANDS.loadRemovedSources]: {
    args: undefined;
    result: NativeRemovedSourcesResult;
  };
  [NATIVE_COMMANDS.loadRemovedSourceDocument]: {
    args: NativeRestoreRemovedSourceArgs;
    result: NativeRemovedSourceDocument | null;
  };
  [NATIVE_COMMANDS.restoreRemovedSource]: {
    args: NativeRestoreRemovedSourceArgs;
    result: NativeRestoreRemovedSourceResult;
  };
  [NATIVE_COMMANDS.devReimportCurrentTopicSource]: {
    args: { node_id: string };
    result: NativeDevReimportCurrentTopicSourceResult;
  };
  [NATIVE_COMMANDS.loadPdfImportsInventory]: {
    args: undefined;
    result: NativePdfImportsInventory;
  };
  [NATIVE_COMMANDS.loadImportManagerSettings]: {
    args: undefined;
    result: ImportManagerSettings;
  };
  [NATIVE_COMMANDS.loadWatchedFolderBindings]: {
    args: undefined;
    result: NativeWatchedFolderBindingsState;
  };
  [NATIVE_COMMANDS.previewWatchedFolderReconnect]: {
    args: { binding_id: string; folder_path: string };
    result: NativeWatchedFolderMatchPreview;
  };
  [NATIVE_COMMANDS.confirmWatchedFolderReconnect]: {
    args: { binding_id: string; folder_path: string; highlight_path?: string };
    result: NativeWatchedFolderMatchPreview;
  };
  [NATIVE_COMMANDS.disconnectWatchedFolder]: {
    args: { binding_id: string };
    result: NativeWatchedFolderBinding;
  };
  [NATIVE_COMMANDS.removeWatchedFolder]: {
    args: { binding_id: string };
    result: NativeWatchedFolderBinding[];
  };
  [NATIVE_COMMANDS.selectImportTextFile]: {
    args: NativeTextImportArgs;
    result: (NativeImportedTextFile | NativeKindleClippingsFile | NativeUnsupportedImportFile)[] | null;
  };
  [NATIVE_COMMANDS.selectImportDirectory]: {
    args: { default_path?: string };
    result: string | null;
  };
  [NATIVE_COMMANDS.saveImportManagerSettings]: {
    args: { settings: ImportManagerSettings };
    result: ImportManagerSettings;
  };
};

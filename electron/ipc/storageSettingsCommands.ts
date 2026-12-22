import fs from 'node:fs';

import { shell, type BrowserWindow } from 'electron';

import { LIBRARY_PATH_LOCATIONS } from '../../lib/platform/libraryPaths.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { resolveAttachmentAssetsDir } from '../attachments/resourceResolver.js';
import { requestAutomaticBackupReconcile } from '../automaticBackupScheduler.js';
import { loadBackupSettings, saveBackupSettings } from '../database/backupSettings.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadReadwiseHostAssignment } from '../database/readwiseHostAssignment.js';
import { ensureSearchAliasFile, searchAliasMirrorStatus, startSearchAliasMirror } from '../database/searchAliasMirror.js';
import { restoreSourceDispositions } from '../database/sourceDispositionRestore.js';
import {
  resetSourceDispositions,
  summarizeSourceDispositions
} from '../database/sourceDispositionStates.js';
import { loadSyncPeers, saveSyncPeers } from '../database/syncPeers.js';
import {
  loadSystemEntryDisplayNames,
  saveSystemEntryDisplayNames
} from '../database/systemEntryDisplayNames.js';
import { refreshGlobalClipShortcutFromSettings } from '../globalClipShortcut.js';
import { loadImportManagerSettings } from '../import/importManagerSettings.js';
import { refreshManagedInboxMonitorFromSettings } from '../import/managedInboxMonitor.js';
import {
  connectReadwiseApiFromClipboard,
  disconnectReadwiseApi,
  loadReadwiseApiConnection
} from '../import/readwiseApiConnection.js';
import {
  loadReadwiseApiScheduleStatus,
  refreshReadwiseApiScheduler
} from '../import/readwiseApiScheduler.js';
import {
  confirmReadwiseIdentityBindingPreview,
  previewReadwiseIdentityBindings
} from '../import/readwiseIdentityBindingPreview.js';
import { exportCurrentArticleMirror } from '../mirror/exportCurrentArticleMirror.js';
import { rebuildMirrorAttachmentLinks } from '../mirror/rebuildAttachmentLinks.js';
import { rebuildMirrorOutput } from '../mirror/rebuildMirrorOutput.js';
import { loadSystemColorMode } from '../nativeAppearance.js';
import {
  loadReviewSchedulerSettings,
  saveReviewSchedulerSettings
} from '../reviewSchedulerSettings.js';
import { resolveReadwiseJoinDecision, selectReadwiseImportDevice } from '../sync/readwiseGroupSetup.js';
import { activateReadwiseWithHandoff } from '../sync/readwiseOwnerHandoff.js';

import { asBoolean, asLiteralUnion, asNullableString, asString } from './commandParsers.js';
import { listCssSnippetFiles, resolveCssSnippetDirectory } from './cssSnippetFiles.js';
import { loadDatabaseMaintenanceStatus } from './databaseMaintenanceStatus.js';
import { handleFolderListCommand } from './folderListCommands.js';
import { handleLibraryMergeCommand } from './libraryMergeCommands.js';
import {
  loadLibraryPathSettings,
  loadLibraryPathSettingsSync,
  openImportRoot,
  updateLibraryPathSetting
} from './libraryPaths.js';
import {
  asFullTextSearchIndexStrategy,
  loadSearchIndexRebuildStatus,
  requestSearchIndexRebuild
} from './searchIndexRebuild.js';
import { exportSourceDispositions, importSourceDispositions } from './sourceDispositionFiles.js';
import { loadAppSettingsState, saveAppSettingsState } from './storage.js';
import { readSettingsObject } from './storageCommandSupport.js';
import { handleExternalSearchStorageCommand } from './storageExternalSearchCommands.js';
import { saveImportManagerSettingsAndPublish } from './storageImportManagerSettingsCommand.js';
import { handlePublishingStorageCommand } from './storagePublishingCommands.js';
import { handleReadwiseCutoverCommand } from './storageReadwiseCutoverCommands.js';
import { handleSourceManagementCommand } from './storageSourceManagementCommands.js';
import { handleWatchedFolderSettingsCommand } from './storageWatchedFolderCommands.js';
import { handleSyncGroupCommand } from './syncGroupCommands.js';
import { handleWebPageRuleCommand } from './webPageRuleCommands.js';
import { notifyWorkspaceContentChanged } from './workspaceContentChangedEvents.js';

function handleSourceDispositionCommand(command: string, window: BrowserWindow | null) {
  if (command === NATIVE_COMMANDS.loadSourceDispositionSummary)
    return summarizeSourceDispositions();
  if (command === NATIVE_COMMANDS.exportSourceDispositions) return exportSourceDispositions(window);
  if (command === NATIVE_COMMANDS.importSourceDispositions) return importSourceDispositions(window);
  if (command === NATIVE_COMMANDS.restoreSourceDispositions) return restoreSourceDispositions();
  if (command === NATIVE_COMMANDS.resetSourceDispositions) return resetSourceDispositions();
  return undefined;
}

async function refreshAfterLibraryHomeChange() {
  try {
    await rebuildMirrorAttachmentLinks();
    await startSearchAliasMirror();
    await refreshManagedInboxMonitorFromSettings();
  } catch (error) {
    console.error('[library-paths] post Library Home update refresh failed', error);
  }
}

async function handleLibraryPathUpdateCommand(args: Record<string, unknown>) {
  const location = asLiteralUnion(args.location, LIBRARY_PATH_LOCATIONS, 'location');
  const result = await updateLibraryPathSetting({
    confirm_existing_library_home:
      args.confirm_existing_library_home === undefined
        ? false
        : asBoolean(args.confirm_existing_library_home, 'confirm_existing_library_home'),
    location,
    path: asNullableString(args.path, 'path')
  });
  if (location === 'library_home') {
    // Moving or adopting a library does not pass through database initialization.
    requestAutomaticBackupReconcile();
    void refreshAfterLibraryHomeChange();
    return result;
  }
  if (location === 'assets_dir') {
    await rebuildMirrorAttachmentLinks();
  }
  await refreshManagedInboxMonitorFromSettings();
  return result;
}

async function handleAppSettingsCommand(command: string, args: Record<string, unknown>) {
  if (command === NATIVE_COMMANDS.loadImportManagerSettings) return loadImportManagerSettings();
  if (command === NATIVE_COMMANDS.loadAppSettingsState) return loadAppSettingsState();
  if (command === NATIVE_COMMANDS.loadSystemColorMode) return loadSystemColorMode();
  if (command === NATIVE_COMMANDS.loadSystemEntryDisplayNames) return loadSystemEntryDisplayNames();
  if (command === NATIVE_COMMANDS.saveSystemEntryDisplayNames)
    return saveSystemEntryDisplayNames(args.payload);
  const folderListResult = handleFolderListCommand(command, args) ?? handleWebPageRuleCommand(command, args);
  if (folderListResult !== undefined) return folderListResult;
  if (command !== NATIVE_COMMANDS.saveAppSettingsState) return undefined;
  if (args.pdfPreference !== undefined) {
    await saveAppSettingsState({}, args.pdfPreference);
    return null;
  }
  await saveAppSettingsState(readSettingsObject(args.settings));
  refreshGlobalClipShortcutFromSettings();
  await refreshManagedInboxMonitorFromSettings();
  return null;
}

function handleSourceSettingsCommand(command: string, args: Record<string, unknown>) {
  const managementResult = handleSourceManagementCommand(command, args);
  return managementResult === undefined ? handleExternalSearchStorageCommand(command, args) : managementResult;
}

async function handleReadwiseHostCommand(command: string, args: Record<string, unknown>, window: BrowserWindow | null) {
  const cutoverResult = await handleReadwiseCutoverCommand(command, window);
  if (cutoverResult !== undefined) return cutoverResult;
  if (command === NATIVE_COMMANDS.loadReadwiseHostAssignment) return loadReadwiseHostAssignment();
  if (command === NATIVE_COMMANDS.resolveReadwiseJoinDecision) return resolveReadwiseJoinDecision();
  if (command === NATIVE_COMMANDS.selectReadwiseImportDevice)
    return selectReadwiseImportDevice(asString(args.device_id, 'device_id'));
  if (command === NATIVE_COMMANDS.activateReadwiseOnThisHost) {
    const result = await activateReadwiseWithHandoff();
    await refreshReadwiseApiScheduler();
    return result;
  }
  if (command === NATIVE_COMMANDS.loadReadwiseApiConnection) return loadReadwiseApiConnection();
  if (command === NATIVE_COMMANDS.loadReadwiseApiScheduleStatus) return loadReadwiseApiScheduleStatus();
  if (command === NATIVE_COMMANDS.connectReadwiseApiFromClipboard) {
    const result = await connectReadwiseApiFromClipboard(
      {},
      args.connection_intent === 'migration' ? 'migration' : 'normal'
    );
    if (result.status === 'connected' && args.connection_intent !== 'migration' &&
        (await runWithDatabaseConnectionOwner(loadReadwiseHostAssignment)).legacy_unassigned) {
      // A device that just merged groups cannot choose yet; the choice follows once the settings arrive.
      await activateReadwiseWithHandoff().catch((error: unknown) => {
        if (!(error instanceof Error && error.message === 'readwise_group_setup_settling')) throw error;
      });
    }
    await refreshReadwiseApiScheduler();
    return result;
  }
  if (command === NATIVE_COMMANDS.disconnectReadwiseApi) {
    const result = disconnectReadwiseApi();
    await refreshReadwiseApiScheduler();
    return result;
  }
  if (command === NATIVE_COMMANDS.previewReadwiseIdentityBindings) return previewReadwiseIdentityBindings();
  if (command === NATIVE_COMMANDS.confirmReadwiseIdentityBindings) {
    return confirmReadwiseIdentityBindingPreview(asString(args.preview_id, 'preview_id'));
  }
  return undefined;
}

async function openCssSnippetFolder() {
  const { directory } = await resolveCssSnippetDirectory(loadLibraryPathSettingsSync().library_home, true);
  if (await shell.openPath(directory)) throw new Error('Could not open the CSS snippet folder.');
  return null;
}

async function openAttachmentsFolder() {
  const directory = resolveAttachmentAssetsDir();
  await fs.promises.mkdir(directory, { recursive: true });
  if (await shell.openPath(directory)) throw new Error('Could not open the Attachments folder.');
  return null;
}

async function handleSearchAliasCommand(command: string) {
  if (command === NATIVE_COMMANDS.loadSearchAliasFileStatus) return searchAliasMirrorStatus();
  if (command !== NATIVE_COMMANDS.openSearchAliasFile) return undefined;
  const filePath = await ensureSearchAliasFile();
  const openError = await shell.openPath(filePath);
  if (openError) throw new Error(openError);
  return searchAliasMirrorStatus();
}

function saveBackupSettingsAndReschedule(args: Record<string, unknown>) {
  const saved = saveBackupSettings(readSettingsObject(args.settings));
  requestAutomaticBackupReconcile();
  return saved;
}

export async function handleSettingsStorageCommand(
  command: string,
  args: Record<string, unknown>,
  window: BrowserWindow | null = null
) {
  if (command === NATIVE_COMMANDS.listCssSnippetFiles) return listCssSnippetFiles(loadLibraryPathSettingsSync().library_home);
  if (command === NATIVE_COMMANDS.openCssSnippetFolder) return openCssSnippetFolder();
  if (command === NATIVE_COMMANDS.openAttachmentsFolder) return openAttachmentsFolder();
  const externalSearchResult = handleSourceSettingsCommand(command, args);
  if (externalSearchResult !== undefined) return externalSearchResult;
  const syncGroupResult = handleSyncGroupCommand(command, args);
  if (syncGroupResult !== undefined) return syncGroupResult;
  const publishingResult = await handlePublishingStorageCommand(command, args);
  if (publishingResult !== undefined) {
    if (command === NATIVE_COMMANDS.updateFoliolePublishSiteAddress)
      notifyWorkspaceContentChanged(null, { requestSync: false });
    return publishingResult;
  }
  const appSettingsResult = await handleAppSettingsCommand(command, args);
  if (appSettingsResult !== undefined) return appSettingsResult;
  if (command === NATIVE_COMMANDS.loadSearchIndexRebuildStatus)
    return loadSearchIndexRebuildStatus();
  const aliasResult = await handleSearchAliasCommand(command);
  if (aliasResult !== undefined) return aliasResult;
  if (command === NATIVE_COMMANDS.rebuildSearchIndex) {
    return requestSearchIndexRebuild(asFullTextSearchIndexStrategy(args.strategy));
  }
  if (command === NATIVE_COMMANDS.loadSyncPeers) return loadSyncPeers();
  if (command === NATIVE_COMMANDS.saveSyncPeers) {
    return saveSyncPeers(
      Array.isArray(args.peers) ? (args.peers as Parameters<typeof saveSyncPeers>[0]) : []
    );
  }
  if (command === NATIVE_COMMANDS.loadLibraryPathSettings) return loadLibraryPathSettings();
  const readwiseHostResult = await handleReadwiseHostCommand(command, args, window);
  if (readwiseHostResult !== undefined) return readwiseHostResult;
  const watchedFolderResult = handleWatchedFolderSettingsCommand(command, args);
  if (watchedFolderResult !== undefined) return watchedFolderResult;
  if (command === NATIVE_COMMANDS.openImportRoot) return openImportRoot();
  if (command === NATIVE_COMMANDS.loadDatabaseMaintenanceStatus)
    return loadDatabaseMaintenanceStatus();
  if (command === NATIVE_COMMANDS.loadBackupSettings) return loadBackupSettings();
  const backupToolResult = handleLibraryMergeCommand(command, args, window) ?? handleSourceDispositionCommand(command, window);
  if (backupToolResult !== undefined) return backupToolResult;
  if (command === NATIVE_COMMANDS.rebuildMirrorOutput) return rebuildMirrorOutput();
  if (command === NATIVE_COMMANDS.rebuildMirrorAttachmentLinks)
    return rebuildMirrorAttachmentLinks();
  if (command === NATIVE_COMMANDS.exportCurrentArticleMirror)
    return exportCurrentArticleMirror(asString(args.node_id, 'node_id'), window);
  if (command === NATIVE_COMMANDS.updateLibraryPathSetting) {
    return handleLibraryPathUpdateCommand(args);
  }
  if (command === NATIVE_COMMANDS.saveBackupSettings) return saveBackupSettingsAndReschedule(args);
  if (command === NATIVE_COMMANDS.saveImportManagerSettings)
    return saveImportManagerSettingsAndPublish(args.settings);
  if (command === NATIVE_COMMANDS.loadReviewSchedulerSettings) return loadReviewSchedulerSettings();
  if (command === NATIVE_COMMANDS.saveReviewSchedulerSettings)
    // The window sends back the time it loaded; this save is happening now.
    return saveReviewSchedulerSettings({ ...readSettingsObject(args.settings), updatedAt: undefined });
  return undefined;
}

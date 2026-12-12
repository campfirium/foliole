import { BrowserWindow, dialog, type OpenDialogOptions } from 'electron';

import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { refreshDesktopDailyFlowAfterSuperMemoWrite } from '../database/dailyFlow.js';
import { recordDesktopImportLocation } from '../database/desktopSources.js';
import { resolveExternalSourceLocationByAddress } from '../database/externalSearchCacheRead.js';
import { loadReadwiseApiExternalReference } from '../database/readwiseApiExternalDocuments.js';
import { assertKeepImportSourceCanRun } from '../import/keepImportExecutionGuard.js';
import { previewKeepImportRule, type KeepImportRuleConfig } from '../import/keepImportService.js';
import { promoteReadwiseApiExternalDocument } from '../import/readwiseApiExternalPromotion.js';
import { cancelReadwiseApiReconcile, runReadwiseApiReconcile } from '../import/readwiseApiReconcile.js';
import {
  previewReadwiseImportCleanup,
  runReadwiseImportCleanup
} from '../import/readwiseImportCleanup.js';
import { cancelReadwiseReaderImport } from '../import/readwiseReaderImportRun.js';
import { previewReadwiseReaderImport } from '../import/readwiseSyncPreview.js';
import {
  persistSecurityScopedBookmark,
  shouldRequestSecurityScopedBookmarks
} from '../securityScopedBookmarks.js';

import { asString } from './commandParsers.js';
import type { InvokeContext } from './commands.js';
import type { InvokeRequest } from './contracts.js';
import { rethrowImportAccessError } from './importAccessError.js';
import { runClipboardImport } from './importClipboard.js';
import { runDirectoryImport } from './importDirectory.js';
import { assertExternalSearchImportPath, authorizeSelectedImportDirectoryPath } from './importPathAuthorization.js';
import { runImportForFilePath, runImportForMirrorDocument, runTextFileImport, selectImportTextFile } from './importTextFile.js';
import { pickSuperMemoSource, selectSuperMemoCollection } from './readSuperMemoSource.js';
import { handleReadwiseBookActionCommand } from './readwiseBookActionCommands.js';
import { runReadwiseImportCommand } from './readwiseImportCommandRun.js';
import { inspectReadwiseReaderSetup } from './readwiseReaderSetup.js';
import { handleSuperMemoImportCommand } from './superMemoImportCommands.js';
import { activateSavedSuperMemoSource, clearSuperMemoSourceSelection, getSuperMemoSourceSelection, handleSuperMemoSource } from './superMemoSourceLink.js';
import { notifyWorkspaceContentChanged } from './workspaceContentChangedEvents.js';

function resolveNativeHighlightPolicy(value: unknown) {
  return value === 'adopt' ? 'adopt' : 'reference_only';
}

function resolveNativeHighlightMode(value: unknown) {
  return value === 'split' ? 'split' : 'merged';
}

function resolveKeepImportSourceType(value: unknown) {
  return value === 'readwise' ? 'readwise' : 'generic';
}

function resolveTargetWindow(context?: InvokeContext) {
  if (context?.sender) {
    const window = BrowserWindow.fromWebContents(context.sender);
    if (window) {
      return window;
    }
  }
  return BrowserWindow.getFocusedWindow();
}

function notifyIfTextImportChanged(
  result: Awaited<ReturnType<typeof runTextFileImport>> | Awaited<ReturnType<typeof runImportForFilePath>>,
  originWindow: BrowserWindow | null = null
) {
  if (result?.result_status !== 'failed' && result?.node_id) {
    notifyWorkspaceContentChanged(originWindow);
  }
}

function notifyIfDirectoryImportChanged(result: Awaited<ReturnType<typeof runDirectoryImport>>, originWindow: BrowserWindow | null = null) {
  if (result && result.imported_count > 0) {
    notifyWorkspaceContentChanged(originWindow);
  }
}

async function selectImportDirectory(args: Record<string, unknown>, context?: InvokeContext) {
  const window = resolveTargetWindow(context);
  const options: OpenDialogOptions = {
    ...(args.default_path === undefined ? {} : { defaultPath: asString(args.default_path, 'default_path') }),
    properties: ['openDirectory', 'createDirectory'],
    securityScopedBookmarks: shouldRequestSecurityScopedBookmarks()
  };
  const selection = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options);
  if (selection.canceled || selection.filePaths.length === 0) {
    return null;
  }
  const selectedPath = selection.filePaths[0] ?? null;
  if (selectedPath) {
    persistSecurityScopedBookmark(selectedPath, selection.bookmarks?.[0]);
    await authorizeSelectedImportDirectoryPath(selectedPath).catch(rethrowImportAccessError);
  }
  return selectedPath;
}

export async function handleImportCommand(request: InvokeRequest, context?: InvokeContext) {
  const args = (request.args ?? {}) as Record<string, unknown>;

  if (request.command === NATIVE_COMMANDS.pickSuperMemoSource) return pickSuperMemoSource(resolveTargetWindow(context));
  if (request.command === NATIVE_COMMANDS.readSuperMemoSource) return handleSuperMemoSource(args);
  if (request.command === NATIVE_COMMANDS.getSuperMemoSourceSelection) {
    return args.refreshDeletions === true
      ? runWithDatabaseConnectionOwner(() => getSuperMemoSourceSelection(true))
      : getSuperMemoSourceSelection();
  }
  if (request.command === NATIVE_COMMANDS.activateSavedSuperMemoSource) {
    return activateSavedSuperMemoSource(asString(args.filePath, 'filePath'));
  }
  if (request.command === NATIVE_COMMANDS.clearSuperMemoSourceSelection) return clearSuperMemoSourceSelection();
  if (request.command === NATIVE_COMMANDS.selectSuperMemoCollection) {
    const filePath = asString(args.filePath, 'filePath');
    return selectSuperMemoCollection(resolveTargetWindow(context), filePath,
      asString(args.title, 'title'), args.candidate === undefined ? undefined : asString(args.candidate, 'candidate'),
      (await getSuperMemoSourceSelection())?.filePath === filePath);
  }
  const draftResult = await handleSuperMemoImportCommand(request.command, args, refreshDesktopDailyFlowAfterSuperMemoWrite);
  if (draftResult !== undefined) {
    if (request.command === NATIVE_COMMANDS.runSuperMemoImport || request.command === NATIVE_COMMANDS.adjustSuperMemoImport) {
      notifyWorkspaceContentChanged();
    }
    return draftResult;
  }
  const readwiseResult = await handleReadwiseImportCommand(request, args, context);
  if (readwiseResult !== undefined) {
    return readwiseResult;
  }
  const textImportResult = await handleTextImportCommand(request, args, context);
  if (textImportResult !== undefined) {
    return textImportResult;
  }
  if (request.command === NATIVE_COMMANDS.previewKeepImportRule) {
    const input: KeepImportRuleConfig = {
      directoryPath: asString(args.directory_path, 'directory_path'),
      highlightMode: resolveNativeHighlightMode(args.highlight_mode),
      highlightPolicy: resolveNativeHighlightPolicy(args.highlight_policy),
      ...(typeof args.highlight_path === 'string' ? { highlightDirectoryPath: args.highlight_path } : {}),
      ruleId: asString(args.rule_id, 'rule_id'),
      sourceType: resolveKeepImportSourceType(args.source_type)
    };
    assertKeepImportSourceCanRun(input);
    return previewKeepImportRule(input);
  }
  if (request.command === NATIVE_COMMANDS.selectImportDirectory) {
    return selectImportDirectory(args, context);
  }
  return undefined;
}

async function handleReadwiseImportCommand(
  request: InvokeRequest,
  args: Record<string, unknown>,
  context?: InvokeContext
) {
  if (request.command === NATIVE_COMMANDS.inspectReadwiseReaderSetup) {
    return inspectReadwiseReaderSetup(args as Parameters<typeof inspectReadwiseReaderSetup>[0]);
  }
  if (request.command === NATIVE_COMMANDS.previewReadwiseReaderImport) {
    return previewReadwiseReaderImport(args.settings);
  }
  if (request.command === NATIVE_COMMANDS.runReadwiseReaderImport) {
    const origin = resolveTargetWindow(context);
    return runReadwiseImportCommand({ ...args, window: origin }, origin);
  }
  if (request.command === NATIVE_COMMANDS.cancelReadwiseReaderImport) {
    return cancelReadwiseReaderImport();
  }
  if (request.command === NATIVE_COMMANDS.runReadwiseApiReconcile) {
    return runReadwiseApiReconcile();
  }
  if (request.command === NATIVE_COMMANDS.cancelReadwiseApiReconcile) {
    return cancelReadwiseApiReconcile();
  }
  if (request.command === NATIVE_COMMANDS.previewReadwiseImportCleanup) {
    return runWithDatabaseConnectionOwner(previewReadwiseImportCleanup);
  }
  if (request.command === NATIVE_COMMANDS.runReadwiseImportCleanup) {
    const result = await runWithDatabaseConnectionOwner(runReadwiseImportCleanup);
    if (result.deleted_count > 0) {
      notifyWorkspaceContentChanged();
    }
    return result;
  }
  const bookAction = await handleReadwiseBookActionCommand(request, args, resolveTargetWindow(context));
  if (bookAction !== undefined) return bookAction;
  if (request.command === NATIVE_COMMANDS.runTextFileImport) {
    return undefined;
  }
  return undefined;
}

async function runImportForExternalAddress(args: Record<string, unknown>) {
  const requestedPath = asString(args.absolute_path, 'absolute_path');
  const filePath = await assertExternalSearchImportPath(requestedPath);
  // Indexed addresses keep the folder as registered, which may differ from the real path.
  const sourceLocation = resolveExternalSourceLocationByAddress(requestedPath)
    ?? resolveExternalSourceLocationByAddress(filePath);
  const result = await runImportForFilePath(filePath, args);
  if (sourceLocation) {
    await runWithDatabaseConnectionOwner(() => recordDesktopImportLocation({
      configRef: sourceLocation.folder_id,
      location: sourceLocation.relative_path,
      sourceFingerprint: result.source_fingerprint,
      sourceType: 'external',
      updatedAt: result.imported_at
    }));
  }
  return result;
}

async function handleTextImportCommand(
  request: InvokeRequest,
  args: Record<string, unknown>,
  context?: InvokeContext
) {
  if (request.command === NATIVE_COMMANDS.runTextFileImport) {
    const originWindow = resolveTargetWindow(context);
    const result = await runTextFileImport(originWindow, args).catch(rethrowImportAccessError);
    notifyIfTextImportChanged(result, originWindow);
    return result;
  }
  if (request.command === NATIVE_COMMANDS.runClipboardImport) {
    const originWindow = resolveTargetWindow(context);
    const result = await runClipboardImport(args);
    notifyIfTextImportChanged(result, originWindow);
    return result;
  }
  if (request.command === NATIVE_COMMANDS.openGlobalCapturePanel) {
    const { runGlobalClipToInbox } = await import('../globalClipToInbox.js');
    await runGlobalClipToInbox({}, 'panel');
    return null;
  }
  if (request.command === NATIVE_COMMANDS.runDirectoryImport) {
    const originWindow = resolveTargetWindow(context);
    const result = await runDirectoryImport(originWindow, args).catch(rethrowImportAccessError);
    notifyIfDirectoryImportChanged(result, originWindow);
    return result;
  }
  if (request.command === NATIVE_COMMANDS.selectImportTextFile) {
    return selectImportTextFile(resolveTargetWindow(context)).catch(rethrowImportAccessError);
  }
  if (request.command === NATIVE_COMMANDS.importExternalSearchDocument) {
    const documentId = typeof args.document_id === 'string' ? args.document_id.trim() : '';
    if (documentId) {
      const isReadwiseDocument = await runWithDatabaseConnectionOwner(() =>
        Boolean(loadReadwiseApiExternalReference(documentId)));
      const result = isReadwiseDocument
        ? await runWithDatabaseConnectionOwner(() => promoteReadwiseApiExternalDocument(documentId))
        : await runImportForMirrorDocument(documentId, args);
      notifyIfTextImportChanged(result, resolveTargetWindow(context));
      return result;
    }
    const result = await runImportForExternalAddress(args);
    notifyIfTextImportChanged(result, resolveTargetWindow(context));
    return result;
  }
  return undefined;
}

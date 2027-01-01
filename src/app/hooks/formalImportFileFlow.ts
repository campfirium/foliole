import { requestKindleBookImport } from '../../features/highlightImport/kindleImportRequest';
import { isImportAccessDenied } from '../../shared/platform/import/importAccess';
import {
  runRuntimeTextFileImport,
  selectRuntimeImportTextFile,
  type RuntimeImportedTextFile,
  type RuntimeTextImportResult
} from '../../shared/platform/importExecutionRuntimeRepository';
import { refreshWorkspaceState } from '../../store/workspaceRefreshScheduler';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { requestEpubImportChoice, requestEpubImportReleaseMode, type EpubImportChoice } from './epubImportReleaseModeDialogStore';
import { notifyFormalImportUnsupported } from './formalImportUnsupportedNotice';
import { applyImportWorkspacePatch, refreshImportWorkspaceOnce } from './formalImportWorkspacePatch';

export interface FormalImportFileFlowOptions {
  /** Gets each topic a file has become. */
  onImported?: (nodeId: string) => void;
  onImportStarted?: () => void;
  /** Set where only a book will do, so that a file of Kindle highlights is refused. */
  refuseKindleClippings?: boolean;
}

async function applyImportedFile(
  file: RuntimeImportedTextFile,
  result: RuntimeTextImportResult,
  choice: EpubImportChoice | null
) {
  if (!result.nodeId || result.resultStatus === 'failed') {
    return;
  }
  if (!applyImportWorkspacePatch(result.importId, result.nodeMutationPatch)) {
    await refreshImportWorkspaceOnce(result.importId, () => refreshWorkspaceState('formal-import'));
  }
  if (file.kind !== 'epub') return;
  const mode = choice?.mode ?? await requestEpubImportReleaseMode(file);
  if (!mode) {
    return;
  }
  useWorkspaceStore.getState().setNodeSequentialReading(result.nodeId, mode === 'sequential');
}

export async function runFormalImportFileFlow(options: FormalImportFileFlowOptions = {}): Promise<RuntimeTextImportResult | null> {
  const selection = await selectRuntimeImportTextFile() ?? [];
  const selectedFiles = selection.filter((file): file is RuntimeImportedTextFile => 'kind' in file);
  const clippings = selection.filter(file => 'kindleClippings' in file);
  const unsupportedNames = selection.filter(file => 'unsupported' in file || (options.refuseKindleClippings && 'kindleClippings' in file))
    .map(file => file.fileName);
  try {
    return selectedFiles.length ? await importSelectedFiles(selectedFiles, options) : null;
  } finally {
    // The other files keep importing; the refused ones are named once nothing else is being asked.
    notifyFormalImportUnsupported('file', unsupportedNames);
    if (!options.refuseKindleClippings) requestKindleBookImport(clippings.map(file => file.filePath));
  }
}

async function importSelectedFiles(selectedFiles: RuntimeImportedTextFile[], options: FormalImportFileFlowOptions) {
  options.onImportStarted?.();
  let lastResult: RuntimeTextImportResult | null = null;
  let failedResult: RuntimeTextImportResult | null = null;
  const skippedImages: NonNullable<RuntimeTextImportResult['skippedImages']> = [];
  for (const selectedFile of selectedFiles) {
    const choice = selectedFile.epubOutlines ? await requestEpubImportChoice(selectedFile) : null;
    if (selectedFile.epubOutlines && !choice) continue;
    const result = await runRuntimeTextFileImport(undefined, undefined, {
      filePath: selectedFile.filePath,
      ...(choice && choice.splitDepth !== null ? { epubSplitDepth: choice.splitDepth } : {})
    });
    if (!result) continue;
    lastResult = result;
    skippedImages.push(...result.skippedImages ?? []);
    if (result.resultStatus === 'failed' && (!failedResult || isImportAccessDenied(result.failureReason))) failedResult = result;
    await applyImportedFile(selectedFile, result, choice);
    if (result.nodeId && result.resultStatus !== 'failed') options.onImported?.(result.nodeId);
  }
  const shown = failedResult ?? lastResult;
  return shown && skippedImages.length ? { ...shown, skippedImages } : shown;
}

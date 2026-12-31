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
  onImportStarted?: () => void;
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
  const selectedFiles = selection.filter((file): file is RuntimeImportedTextFile => !('unsupported' in file));
  const unsupportedNames = selection.filter(file => 'unsupported' in file).map(file => file.fileName);
  try {
    return selectedFiles.length ? await importSelectedFiles(selectedFiles, options) : null;
  } finally {
    // The other files keep importing; the refused ones are named once nothing else is being asked.
    notifyFormalImportUnsupported('file', unsupportedNames);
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
  }
  const shown = failedResult ?? lastResult;
  return shown && skippedImages.length ? { ...shown, skippedImages } : shown;
}

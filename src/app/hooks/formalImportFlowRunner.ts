import {
  type RuntimeDirectoryImportResult,
  type RuntimeTextImportResult
} from '../../shared/platform/importExecutionRuntimeRepository';
import { refreshWorkspaceState } from '../../store/workspaceRefreshScheduler';

import { notifyFormalImportAccessDenied, notifyFormalImportResultAccessDenied } from './formalImportAccessNotice';
import { notifyFormalImportSkippedImages } from './formalImportSkippedImagesNotice';
import {
  applyCancelledImportStatus,
  applyImportFailureStatus,
  useFormalImportState
} from './formalImportState';
import { notifyFormalImportErrorUnsupported, notifyFormalImportResultUnsupported } from './formalImportUnsupportedNotice';
import { applyImportWorkspacePatch, refreshImportWorkspaceOnce } from './formalImportWorkspacePatch';

export function shouldRehydrateWorkspace(result: RuntimeTextImportResult) {
  return Boolean(result.nodeId);
}

export function shouldRehydrateDirectoryImport(result: RuntimeDirectoryImportResult) {
  return result.entries.some((entry) => shouldRehydrateWorkspace(entry));
}

export async function runImportFlow<Result extends RuntimeTextImportResult | RuntimeDirectoryImportResult>(
  runner: () => Promise<Result | null>,
  shouldRehydrate: (result: Result) => boolean,
  refreshOverview: () => Promise<void>,
  applyResultStatus?: (result: Result) => void,
  chooseAgain?: () => void
) {
  if (useFormalImportState.getState().isImporting) {
    return false;
  }
  useFormalImportState.setState({ isImporting: true });
  try {
    const importResult = await runner();
    if (!importResult) {
      applyCancelledImportStatus();
      return false;
    }
    const importId = 'importId' in importResult
      ? importResult.importId
      : importResult.entries[importResult.entries.length - 1]?.importId;
    const didApplyPatch = 'nodeMutationPatch' in importResult
      ? applyImportWorkspacePatch(
          importId,
          importResult.nodeMutationPatch
        )
      : false;
    if (!didApplyPatch && shouldRehydrate(importResult)) {
      await refreshImportWorkspaceOnce(importId, () => refreshWorkspaceState('formal-import'));
    }
    if (applyResultStatus) {
      applyResultStatus(importResult);
    }
    await refreshOverview();
    useFormalImportState.setState({ isImporting: false });
    notifyFormalImportResultAccessDenied(importResult, chooseAgain);
    notifyFormalImportSkippedImages(importResult);
    notifyFormalImportResultUnsupported(importResult);
    return true;
  } catch (error) {
    applyImportFailureStatus(error instanceof Error ? error.message : 'Unknown import failure');
    notifyFormalImportAccessDenied(error, chooseAgain);
    notifyFormalImportErrorUnsupported(error);
    return false;
  }
}

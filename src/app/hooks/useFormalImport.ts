import { useCallback, useEffect } from 'react';

import { hasAppRuntimeCommandRepository } from '../../shared/platform/appRuntimeCommandRepository';
import {
  runRuntimeClipboardImport,
  runRuntimeDirectoryImport
} from '../../shared/platform/importExecutionRuntimeRepository';
import { loadRuntimeImportOverview } from '../../shared/platform/importOverviewRuntimeRepository';
import { refreshWorkspaceState } from '../../store/workspaceRefreshScheduler';

import { useFormalImportAccessNotice } from './formalImportAccessNotice';
import { runFormalImportFileFlow, type FormalImportFileFlowOptions } from './formalImportFileFlow';
import {
  runImportFlow,
  shouldRehydrateDirectoryImport,
  shouldRehydrateWorkspace
} from './formalImportFlowRunner';
import { runResetImportDataFlow } from './formalImportReset';
import { useFormalImportSkippedImagesNotice } from './formalImportSkippedImagesNotice';
import {
  applyImportFailureStatus,
  applyImportResultStatus,
  DEFAULT_IMPORT_OVERVIEW,
  getFormalImportFailureMessage,
  getFormalImportLatestResult,
  getFormalImportWebLinkFallback,
  useFormalImportState
} from './formalImportState';
import {
  buildStatusFromOverview,
  DEFAULT_FORMAL_IMPORT_STATUS
} from './formalImportStatus';
import { useFormalImportUnsupportedNotice } from './formalImportUnsupportedNotice';
import {
  refreshImportWorkspaceOnce,
  resetAppliedImportWorkspacePatches
} from './formalImportWorkspacePatch';
import { useManagedInboxFocusRefresh, useManagedInboxUpdateSubscription } from './useManagedInboxRefresh';

export {
  getFormalImportFailureMessage,
  getFormalImportLatestResult,
  getFormalImportWebLinkFallback
};

let managedInboxRefreshInFlight: Promise<void> | null = null;
let managedInboxQueuedRefreshImportId: string | null = null;

async function refreshFormalImportOverview(
  triggerImportId?: string,
  options: { rehydrateFreshResult?: boolean } = {}
) {
  const overview = await loadRuntimeImportOverview();
  if (!overview) {
    return;
  }

  const latestResult = overview.latestResult;
  const previousImportId = useFormalImportState.getState().lastSeenResultImportId;
  const nextImportId = triggerImportId ?? latestResult?.importId ?? null;
  const hasFreshImport = Boolean(nextImportId && nextImportId !== previousImportId);
  const triggeredLatestResult = triggerImportId && latestResult?.importId === triggerImportId ? latestResult : null;
  if (
    triggeredLatestResult &&
    shouldRehydrateWorkspace(triggeredLatestResult)
  ) {
    await refreshImportWorkspaceOnce(triggerImportId, () => refreshWorkspaceState('managed-inbox'));
  } else if (
    !triggerImportId &&
    options.rehydrateFreshResult !== false &&
    latestResult &&
    hasFreshImport &&
    shouldRehydrateWorkspace(latestResult)
  ) {
    await refreshImportWorkspaceOnce(latestResult.importId, () => refreshWorkspaceState('formal-import'));
  }

  useFormalImportState.setState({
    hasLoadedOverview: true,
    lastSeenResultImportId: nextImportId,
    overview,
    status: buildStatusFromOverview(overview)
  });
}

export function resetFormalImportState() {
  useFormalImportAccessNotice.setState({ notice: null });
  useFormalImportSkippedImagesNotice.setState({ documents: [] });
  useFormalImportUnsupportedNotice.setState({ names: [] });
  managedInboxRefreshInFlight = null;
  managedInboxQueuedRefreshImportId = null;
  resetAppliedImportWorkspacePatches();
  useFormalImportState.setState({
    hasLoadedOverview: false,
    isImporting: false,
    lastSeenResultImportId: null,
    overview: DEFAULT_IMPORT_OVERVIEW,
    status: DEFAULT_FORMAL_IMPORT_STATUS
  });
}

async function refreshManagedInboxOverview(importId?: string) {
  if (managedInboxRefreshInFlight) {
    managedInboxQueuedRefreshImportId = importId ?? managedInboxQueuedRefreshImportId;
    await managedInboxRefreshInFlight;
    if (managedInboxQueuedRefreshImportId) {
      const queuedImportId = managedInboxQueuedRefreshImportId;
      managedInboxQueuedRefreshImportId = null;
      await refreshManagedInboxOverview(queuedImportId);
    }
    return;
  }
  const nextImportId = importId ?? managedInboxQueuedRefreshImportId ?? undefined;
  managedInboxQueuedRefreshImportId = null;
  managedInboxRefreshInFlight = refreshFormalImportOverview(nextImportId).finally(() => {
    managedInboxRefreshInFlight = null;
  });
  await managedInboxRefreshInFlight;
}

function useFormalImportBootstrap(isAvailable: boolean, hasLoadedOverview: boolean) {
  useEffect(() => {
    if (!isAvailable || hasLoadedOverview) {
      return;
    }
    void refreshFormalImportOverview(undefined, { rehydrateFreshResult: false });
  }, [hasLoadedOverview, isAvailable]);
  useManagedInboxUpdateSubscription(isAvailable, refreshManagedInboxOverview);
  useManagedInboxFocusRefresh(isAvailable, refreshManagedInboxOverview);
}

function startFileImport(options?: FormalImportFileFlowOptions): Promise<boolean> {
  return runImportFlow(
    () => runFormalImportFileFlow(options),
    shouldRehydrateWorkspace,
    () => refreshFormalImportOverview(undefined, { rehydrateFreshResult: false }),
    applyImportResultStatus,
    () => { void startFileImport(options); }
  );
}

/** Imports a book the user is asked for, the usual way, and tells which topic it has become. */
export async function importOriginalBook() {
  const imported: string[] = [];
  await startFileImport({ onImported: (nodeId) => imported.push(nodeId), refuseKindleClippings: true });
  return imported[0] ?? null;
}

function useFileImportActions() {
  const startImportFile = useCallback((options?: FormalImportFileFlowOptions) => startFileImport(options), []);
  const startImportDirectory = useCallback(
    function chooseDirectory() {
      return runImportFlow(
        runRuntimeDirectoryImport,
        shouldRehydrateDirectoryImport,
        () => refreshFormalImportOverview(undefined, { rehydrateFreshResult: false }),
        undefined,
        () => { void chooseDirectory(); }
      );
    },
    []
  );
  return { startImportFile, startImportDirectory };
}

function useFormalImportActions() {
  const startClipboardImport = useCallback(
    (detail?: { targetParentNodeId?: string; webLinkPdfUrl?: string }) =>
      runImportFlow(
        () => runRuntimeClipboardImport(
          undefined,
          undefined,
          detail?.targetParentNodeId || detail?.webLinkPdfUrl ? {
            ...(detail.targetParentNodeId ? { targetParentNodeId: detail.targetParentNodeId } : {}),
            ...(detail.webLinkPdfUrl ? { webLinkPdfUrl: detail.webLinkPdfUrl } : {})
          } : undefined
        ),
        shouldRehydrateWorkspace,
        () => refreshFormalImportOverview(undefined, { rehydrateFreshResult: false }),
        applyImportResultStatus
      ),
    []
  );
  const fileImportActions = useFileImportActions();
  const resetImportData = useCallback(
    () =>
      runResetImportDataFlow({
        getIsImporting: () => useFormalImportState.getState().isImporting,
        rehydrateWorkspace: () => refreshWorkspaceState('import-overview-reset'),
        refreshOverview: refreshFormalImportOverview,
        setFailureStatus: applyImportFailureStatus,
        setImporting: (isImporting) => useFormalImportState.setState({ isImporting }),
        setResetStatus: (deletedRootNodeCount) =>
          useFormalImportState.setState((current) => ({
            isImporting: false,
            status: {
              ...current.status,
              inboxLanding: 'Imported content and records cleared',
              lastRun: `Import reset · ${deletedRootNodeCount} root items removed`
            }
          }))
      }),
    []
  );
  return { resetImportData, startClipboardImport, ...fileImportActions };
}

export function useFormalImport() {
  const hasLoadedOverview = useFormalImportState((state) => state.hasLoadedOverview);
  const isImporting = useFormalImportState((state) => state.isImporting);
  const overview = useFormalImportState((state) => state.overview);
  const status = useFormalImportState((state) => state.status);
  const isAvailable = hasAppRuntimeCommandRepository();
  const actions = useFormalImportActions();

  useFormalImportBootstrap(isAvailable, hasLoadedOverview);
  return {
    isAvailable,
    isImporting,
    overview,
    ...actions,
    status
  };
}

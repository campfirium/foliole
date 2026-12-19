import { create } from 'zustand';

import type { RuntimeTextImportResult } from '../../shared/platform/importExecutionRuntimeRepository';
import type { RuntimeImportOverview } from '../../shared/platform/importOverviewRuntimeRepository';
import type { RuntimeWebLinkFallbackReason, RuntimeWebLinkLargePdf } from '../../shared/platform/importRuntimePayloads';

import {
  buildSuccessStatus,
  DEFAULT_FORMAL_IMPORT_STATUS,
  formatImportTimestamp,
  type FormalImportStatus
} from './formalImportStatus';

export const DEFAULT_IMPORT_OVERVIEW: RuntimeImportOverview = {
  latestFailure: null,
  latestResult: null,
  recentRuns: []
};

interface FormalImportUiState {
  hasLoadedOverview: boolean;
  /** Why the last single-link import kept only the link; the overview reread from the library does not carry it. */
  lastWebLinkFallback: { largePdf?: RuntimeWebLinkLargePdf; nodeId: string | null; reason: RuntimeWebLinkFallbackReason; url?: string } | null;
  isImporting: boolean;
  lastSeenResultImportId: string | null;
  overview: RuntimeImportOverview;
  status: FormalImportStatus;
}

export const useFormalImportState = create<FormalImportUiState>(() => ({
  hasLoadedOverview: false,
  isImporting: false,
  lastWebLinkFallback: null,
  lastSeenResultImportId: null,
  overview: DEFAULT_IMPORT_OVERVIEW,
  status: DEFAULT_FORMAL_IMPORT_STATUS
}));

export function applyImportResultStatus(result: RuntimeTextImportResult) {
  useFormalImportState.setState((current) => ({
    isImporting: false,
    lastSeenResultImportId: result.importId,
    lastWebLinkFallback: result.webLinkFallback ? {
      nodeId: result.nodeId, reason: result.webLinkFallback, ...(result.webLinkUrl ? { url: result.webLinkUrl } : {}),
      ...(result.webLinkLargePdf ? { largePdf: result.webLinkLargePdf } : {})
    } : null,
    overview: {
      ...current.overview,
      latestFailure: result.resultStatus === 'failed' ? result : current.overview.latestFailure,
      latestResult: result
    },
    status: buildSuccessStatus(result, formatImportTimestamp(result.importedAt), current.status)
  }));
}

export function applyCancelledImportStatus() {
  useFormalImportState.setState((current) => ({
    isImporting: false,
    status: {
      ...current.status,
      lastRun: 'Import cancelled'
    }
  }));
}

export function applyImportFailureStatus(message: string) {
  useFormalImportState.setState({
    isImporting: false,
    status: {
      ...useFormalImportState.getState().status,
      failures: message,
      lastRun: 'Import failed'
    }
  });
}

export function getFormalImportFailureMessage() {
  const status = useFormalImportState.getState().status;
  return status.lastRun === 'Import failed' && status.failures ? status.failures : null;
}

/**
 * What the import that just finished did with a single link. Every finished import replaces it, and the
 * overview reread from the library does not carry it; an already-saved page records no import at all.
 */
export function getFormalImportWebLinkFallback() {
  return useFormalImportState.getState().lastWebLinkFallback;
}

export function getFormalImportLatestResult() {
  return useFormalImportState.getState().overview.latestResult;
}

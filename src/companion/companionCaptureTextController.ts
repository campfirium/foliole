import { parseSingleWebLink } from '../../lib/core/import/webLinkDetection';
import { importCompanionWebLink, type CompanionWebLinkNotice } from '../shared/platform/companion/runtime/companionWebLinkImport';
import { isAvailableNativeCompanionRuntime } from '../shared/platform/companionWorkspaceRuntimeRepository';
import type { SelectedImportWarning } from '../shared/platform/import/selectedImportFile';
import type { SelectedSkippedImages } from '../shared/platform/import/selectedSkippedImages';

import {
  getCompanionCaptureTextErrorCode,
  persistCompanionCapturedText
} from './companionCaptureTextActions';
import { importCompanionPaperPdf, pendingLargeCompanionPaperPdf, type CompanionLargePaperPdf } from './companionWebLinkPaper';
import type { CompanionEpubReadingModeChoice } from './useCompanionEpubReadingMode';
import type { useCompanionWorkspaceSync } from './useCompanionWorkspaceSync';


type CompanionWorkspaceSyncApi = ReturnType<typeof useCompanionWorkspaceSync>;

export type CompanionCaptureTextSaveError = 'empty' | 'inbox-unavailable' | 'target-unavailable' | 'save-failed'
  | 'unsupported-format' | 'zip-no-markdown' | 'zip-unreadable';

export type CompanionCaptureTextSaveResult =
  | { error: CompanionCaptureTextSaveError }
  /** Every selected book was cancelled, so nothing was written. */
  | { cancelled: true }
  | {
    nodeId: string;
    retryRefresh?: () => Promise<unknown>;
    importWarning?: SelectedImportWarning;
    skippedImages?: SelectedSkippedImages[];
    epubReadingModes?: readonly CompanionEpubReadingModeChoice[];
    /** Files of a multi-file import that could not be imported while the others were saved. */
    failedFileCount?: number;
    /** Why the first of them failed. */
    failedFileError?: CompanionCaptureTextSaveError;
    /** What a pasted web address became, when that needs saying. */
    webLinkNotice?: CompanionWebLinkNotice;
    /** The pasted paper's PDF passed the prompt size: its link was saved, and the user decides on the download. */
    largePdf?: CompanionLargePaperPdf;
  };

export interface CompanionCaptureSaveOptions {
  /** The text came from the clipboard, so one web address there brings in the page. */
  fromClipboard?: boolean;
}

export function createCompanionCaptureTextSaveHandler(workspaceSync: CompanionWorkspaceSyncApi, parentNodeId?: string,
  importWebLink: typeof importCompanionWebLink = importCompanionWebLink, importPaper: typeof importCompanionPaperPdf = importCompanionPaperPdf) {
  return async (text: string, options?: CompanionCaptureSaveOptions): Promise<CompanionCaptureTextSaveResult> => {
    let webLinkNotice: CompanionWebLinkNotice | undefined;
    let largePdf: CompanionLargePaperPdf | undefined;
    try {
      const link = options?.fromClipboard && isAvailableNativeCompanionRuntime() ? parseSingleWebLink(text) : null;
      const web = link ? await importWebLink(link, parentNodeId) : null;
      if (web?.kind === 'imported') {
        const notice = web.notice ? { webLinkNotice: web.notice } : {};
        try { await workspaceSync.refreshAfterMutation(); }
        catch { return { nodeId: web.nodeId, ...notice, retryRefresh: () => workspaceSync.refreshAfterMutation() }; }
        return { nodeId: web.nodeId, ...notice };
      }
      // A page that cannot be brought in is kept as its link, with the reason.
      if (web?.kind === 'paper') {
        const paper = await importPaper(web, workspaceSync, parentNodeId);
        if (!('fallback' in paper)) return paper;
        if (paper.fallback === 'too_large') largePdf = pendingLargeCompanionPaperPdf(web, paper.bytes, workspaceSync, parentNodeId);
        else webLinkNotice = paper.fallback;
      } else if (web) webLinkNotice = web.reason;
      const result = await persistCompanionCapturedText({
        deviceId: workspaceSync.bootstrapState.device_id,
        snapshot: workspaceSync.state.workspace_snapshot,
        ...(parentNodeId === undefined ? {} : { parentNodeId }),
        text
      });
      // A native write already published the new topic; handing the refresh its preview would reread the library.
      const preview = result.published ? undefined : result.snapshot;
      const notice = { ...(webLinkNotice ? { webLinkNotice } : {}), ...(largePdf ? { largePdf } : {}) };
      try {
        await workspaceSync.refreshAfterMutation(preview);
      } catch {
        return { nodeId: result.nodeId, ...notice, retryRefresh: () => workspaceSync.refreshAfterMutation(preview) };
      }
      return { nodeId: result.nodeId, ...notice };
    } catch (error) {
      return { error: getCompanionCaptureTextErrorCode(error) ?? 'save-failed' };
    }
  };
}

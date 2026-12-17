import { downloadCompanionArxivPdf, type CompanionWebLinkOutcome } from '../shared/platform/companion/runtime/companionWebLinkImport';
import type { SelectedImportFile } from '../shared/platform/import/selectedImportFile';

import type { CompanionCaptureTextSaveResult } from './companionCaptureTextController';
import { createCompanionFileImportHandler } from './companionFileImportActions';

type PaperOutcome = Extract<CompanionWebLinkOutcome, { kind: 'paper' }>;
type ImportFile = (file: SelectedImportFile) => Promise<CompanionCaptureTextSaveResult>;
type PaperWorkspace = { refreshAfterMutation(): Promise<unknown> };
type PaperDeps = { download?: typeof downloadCompanionArxivPdf; importFile?: ImportFile; unlimited?: boolean };

/** A PDF that cannot be fetched says why; one past the size a link downloads by itself carries its size. */
export type CompanionPaperFallback =
  | { fallback: 'not_web_page' | 'unreachable' }
  | { fallback: 'too_large'; bytes: number | null };

/**
 * A paper with no web version yet comes in as its PDF through the phone's file import, opened in the PDF reader like
 * a picked PDF; the download is removed once the attachment holds a copy. A PDF that cannot be fetched answers why.
 */
export async function importCompanionPaperPdf(outcome: PaperOutcome, workspace: PaperWorkspace, parentNodeId?: string,
  deps: PaperDeps = {}): Promise<CompanionCaptureTextSaveResult | CompanionPaperFallback> {
  const downloaded = await (deps.download ?? downloadCompanionArxivPdf)(outcome.paper, outcome.url,
    deps.unlimited ? { unlimited: true } : {});
  if (downloaded.kind === 'fallback') {
    return downloaded.reason === 'too_large' ? { fallback: 'too_large', bytes: downloaded.bytes } : { fallback: downloaded.reason };
  }
  try {
    const importFile = deps.importFile ?? createCompanionFileImportHandler(workspace, ...(parentNodeId ? [parentNodeId] : []));
    const result = await importFile(downloaded.file);
    return 'nodeId' in result ? { ...result, webLinkNotice: 'paper_pdf' } : result;
  } finally { await downloaded.dispose(); }
}

/** A paper whose link was saved because its PDF passed the prompt size; `download` brings the PDF in once the user agrees. */
export interface CompanionLargePaperPdf {
  bytes: number | null;
  /** The new Topic, or null when the download or import did not finish; the saved link stays either way. */
  download(): Promise<string | null>;
}

export function pendingLargeCompanionPaperPdf(outcome: PaperOutcome, bytes: number | null, workspace: PaperWorkspace,
  parentNodeId?: string, deps: Omit<PaperDeps, 'unlimited'> = {}): CompanionLargePaperPdf {
  return {
    bytes,
    download: async () => {
      try {
        const result = await importCompanionPaperPdf(outcome, workspace, parentNodeId, { ...deps, unlimited: true });
        return 'nodeId' in result ? result.nodeId : null;
      } catch {
        return null;
      }
    }
  };
}

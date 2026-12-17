import { downloadCompanionArxivPdf, type CompanionWebLinkOutcome } from '../shared/platform/companion/runtime/companionWebLinkImport';
import type { SelectedImportFile } from '../shared/platform/import/selectedImportFile';

import type { CompanionCaptureTextSaveResult } from './companionCaptureTextController';
import { createCompanionFileImportHandler } from './companionFileImportActions';

type PaperOutcome = Extract<CompanionWebLinkOutcome, { kind: 'paper' }>;
type ImportFile = (file: SelectedImportFile) => Promise<CompanionCaptureTextSaveResult>;

/**
 * A paper with no web version yet comes in as its PDF through the phone's file import, opened in the PDF reader like
 * a picked PDF; the download is removed once the attachment holds a copy. A PDF that cannot be fetched answers why.
 */
export async function importCompanionPaperPdf(outcome: PaperOutcome,
  workspace: { refreshAfterMutation(): Promise<unknown> }, parentNodeId?: string,
  deps: { download?: typeof downloadCompanionArxivPdf; importFile?: ImportFile } = {}):
  Promise<CompanionCaptureTextSaveResult | { fallback: 'not_web_page' | 'too_large' | 'unreachable' }> {
  const downloaded = await (deps.download ?? downloadCompanionArxivPdf)(outcome.paper, outcome.url);
  if (downloaded.kind === 'fallback') return { fallback: downloaded.reason };
  try {
    const importFile = deps.importFile ?? createCompanionFileImportHandler(workspace, ...(parentNodeId ? [parentNodeId] : []));
    const result = await importFile(downloaded.file);
    return 'nodeId' in result ? { ...result, webLinkNotice: 'paper_pdf' } : result;
  } finally { await downloaded.dispose(); }
}

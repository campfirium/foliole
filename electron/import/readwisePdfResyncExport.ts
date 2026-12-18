import { readwiseApiOverlapBoundary } from '../database/readwiseApiImportState.js';

import { fetchReadwiseDocumentExportHighlights } from './readwiseApiDocumentExportHighlights.js';
import type { ReadwiseApiFetchDependencies } from './readwiseApiImportFetch.js';
import type { ReadwiseSourceResyncTarget } from './readwiseSourceResyncTarget.js';

export async function prepareReadwisePdfResyncExport(
  target: ReadwiseSourceResyncTarget,
  dependencies: ReadwiseApiFetchDependencies
) {
  const startedAt = new Date().toISOString();
  const checkedAt = target.state.pdfAnnotationsCheckedAt;
  const annotations = await fetchReadwiseDocumentExportHighlights({
    cancelledError: 'readwise_pdf_resync_cancelled',
    connectionRef: target.connectionRef,
    dependencies,
    documentId: target.documentId,
    errorPrefix: 'readwise_pdf',
    updatedAfter: checkedAt ? readwiseApiOverlapBoundary(checkedAt) : null
  });
  return { annotations, startedAt };
}

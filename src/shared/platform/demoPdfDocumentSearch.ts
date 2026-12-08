import { searchPdfDocumentText } from '../../../lib/core/pdf/pdfDocumentTextSearch';
import type { ExtractedPdfPage } from '../../../lib/core/pdf/pdfPageTextExtraction';

import type { RuntimePdfDocumentSearchResult } from './desktop/pdfDocumentSearchRuntimeRepository';
import { loadRuntimeNodeSourceDetails } from './nodeSourceRuntimeRepository';

// Keyed by the PDF's URL so a sample and its excerpts share one extraction for the page's lifetime.
const pageTextsBySource = new Map<string, Promise<ExtractedPdfPage[]>>();

async function extractPageTexts(sourceUrl: string) {
  const response = await fetch(sourceUrl);
  if (!response.ok) throw new Error(`PDF request failed with ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const { extractRuntimePdfPageText } = await import('./runtime/pdfPageTextExtraction');
  return extractRuntimePdfPageText(bytes);
}

function loadPageTexts(sourceUrl: string) {
  let pages = pageTextsBySource.get(sourceUrl);
  if (!pages) {
    pages = extractPageTexts(sourceUrl);
    pageTextsBySource.set(sourceUrl, pages);
    pages.catch(() => pageTextsBySource.delete(sourceUrl));
  }
  return pages;
}

/**
 * The Demo has no native PDF text index, so it reads the page text in the browser with the same extraction and
 * matching the desktop index uses; match offsets therefore line up with the rendered text layer the same way.
 */
export async function searchDemoPdfDocument(nodeId: string, query: string): Promise<RuntimePdfDocumentSearchResult> {
  const source = (await loadRuntimeNodeSourceDetails(nodeId))?.importSource;
  if (source?.sourceKind !== 'pdf' || !source.sourceLocator) return { matches: [], status: 'unavailable' };
  try {
    return { matches: searchPdfDocumentText(await loadPageTexts(source.sourceLocator), query), status: 'ready' };
  } catch {
    return { matches: [], status: 'failed' };
  }
}

export function clearDemoPdfDocumentSearchForTests() {
  pageTextsBySource.clear();
}

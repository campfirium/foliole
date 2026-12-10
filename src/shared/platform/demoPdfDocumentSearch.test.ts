import { afterEach, expect, it, vi } from 'vitest';

import { clearDemoPdfDocumentSearchForTests, searchDemoPdfDocument } from './desktop/demoPdfDocumentSearch';
import { loadRuntimeNodeSourceDetails } from './nodeSourceRuntimeRepository';
import { extractRuntimePdfPageText } from './runtime/pdfPageTextExtraction';

vi.mock('./nodeSourceRuntimeRepository', () => ({ loadRuntimeNodeSourceDetails: vi.fn() }));
vi.mock('./runtime/pdfPageTextExtraction', () => ({ extractRuntimePdfPageText: vi.fn() }));

function pdfSource(sourceLocator: string) {
  return { importSource: { sourceKind: 'pdf', sourceLocator } } as Awaited<ReturnType<typeof loadRuntimeNodeSourceDetails>>;
}

afterEach(() => {
  clearDemoPdfDocumentSearchForTests();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('searches the Demo PDF text in the browser and extracts each PDF only once', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]))));
  vi.mocked(loadRuntimeNodeSourceDetails).mockResolvedValue(pdfSource('https://demo.test/sample.pdf'));
  vi.mocked(extractRuntimePdfPageText).mockResolvedValue([
    { page: 1, pageHeight: 1, pageWidth: 1, text: 'Spaced repetition' },
    { page: 2, pageHeight: 1, pageWidth: 1, text: 'More repetition here' }
  ]);

  const first = await searchDemoPdfDocument('pdf-node', 'Repetition');
  expect(first.status).toBe('ready');
  expect(first.matches.map((match) => [match.page, match.matchStart])).toEqual([[1, 7], [2, 5]]);
  await searchDemoPdfDocument('pdf-node', 'more');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(extractRuntimePdfPageText).toHaveBeenCalledTimes(1);
});

it('reports a Demo node without a PDF source as unavailable', async () => {
  vi.mocked(loadRuntimeNodeSourceDetails).mockResolvedValue(null);
  await expect(searchDemoPdfDocument('note', 'term')).resolves.toEqual({ matches: [], status: 'unavailable' });
});

it('reports a failed PDF read and retries it on the next search', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
  vi.mocked(loadRuntimeNodeSourceDetails).mockResolvedValue(pdfSource('https://demo.test/missing.pdf'));
  await expect(searchDemoPdfDocument('pdf-node', 'term')).resolves.toEqual({ matches: [], status: 'failed' });
  await searchDemoPdfDocument('pdf-node', 'term');
  expect(fetch).toHaveBeenCalledTimes(2);
});

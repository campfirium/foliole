
import { getDocument, GlobalWorkerOptions, PDFDataRangeTransport, version } from 'pdfjs-dist/legacy/build/pdf.mjs';

import { readPdfTextPage, type ExtractedPdfPage } from '../../../../lib/core/pdf/pdfPageTextExtraction';

import { PDF_DOCUMENT_OPTIONS } from './pdfDocumentOptions';
import { configurePdfTextWorker } from './pdfTextWorkerUrl';

/** A PDF pdf.js reads a range at a time, so only the parts the text needs are ever loaded. */
export interface PdfRangeSource {
  byteLength: number;
  readRange(start: number, end: number): Promise<Uint8Array>;
}

export const PDF_TEXT_RANGE_CHUNK_BYTES = 1024 * 1024;

function rangeTransport(source: PdfRangeSource, fail: (error: unknown) => void) {
  const transport = new PDFDataRangeTransport(source.byteLength, null);
  transport.requestDataRange = (begin: number, end: number) => {
    source.readRange(begin, end).then(chunk => transport.onDataRange(begin, chunk), fail);
  };
  return transport;
}

export async function extractRuntimePdfPageText(source: Uint8Array | PdfRangeSource, signal?: AbortSignal): Promise<ExtractedPdfPage[]> {
  signal?.throwIfAborted();
  if (typeof document !== 'undefined') configurePdfTextWorker({ version, GlobalWorkerOptions });
  let readFailure: { error: unknown } | null = null;
  const fail = (error: unknown) => {
    readFailure ??= { error };
    void task.destroy().catch(() => undefined);
  };
  // pdf.js transfers a whole buffer to its worker; preserve the selected original for publication/retry.
  const task = source instanceof Uint8Array
    ? getDocument({ ...PDF_DOCUMENT_OPTIONS, data: Uint8Array.from(source), useWorkerFetch: false })
    : getDocument({ ...PDF_DOCUMENT_OPTIONS, range: rangeTransport(source, fail),
      rangeChunkSize: PDF_TEXT_RANGE_CHUNK_BYTES, disableAutoFetch: true, disableStream: true, useWorkerFetch: false });
  const abort = () => { void task.destroy().catch(() => undefined); };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const document = await task.promise;
    const pages: ExtractedPdfPage[] = [];
    for (let page = 1; page <= document.numPages; page++) {
      signal?.throwIfAborted();
      pages.push(await readPdfTextPage(await document.getPage(page), page, signal));
    }
    signal?.throwIfAborted();
    return pages;
  } catch (error) {
    const failure = readFailure as { error: unknown } | null;
    throw failure ? failure.error : error;
  } finally {
    signal?.removeEventListener('abort', abort);
    await task.destroy();
  }
}

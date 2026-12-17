import { promises as fs } from 'node:fs';

import { getDocument, PDFDataRangeTransport } from 'pdfjs-dist/legacy/build/pdf.mjs';

import { readPdfTextPage, type ExtractedPdfPage } from '../../lib/core/pdf/pdfPageTextExtraction.js';
import type { PdfPageForMatch } from '../../lib/core/readwise/readwisePdfMatch.js';

export type { ExtractedPdfPage };

export function toPdfDocumentData(bytes: Uint8Array) {
  return new Uint8Array(bytes);
}

type PdfPageProxy = Awaited<ReturnType<Awaited<ReturnType<typeof getDocument>['promise']>['getPage']>>;

type PdfLoadingTask = ReturnType<typeof getDocument>;

async function mapPdfPages<T>(loadingTask: PdfLoadingTask, read: (pdfPage: PdfPageProxy, page: number) => Promise<T>) {
  try {
    const document = await loadingTask.promise;
    const pages: T[] = [];
    for (let page = 1; page <= document.numPages; page += 1) {
      pages.push(await read(await document.getPage(page), page));
    }
    return pages;
  } finally {
    await loadingTask.destroy();
  }
}

const PDF_TEXT_RANGE_CHUNK_BYTES = 1024 * 1024;

/** Opens the file for pdf.js a range at a time, so only the parts a read needs are loaded, whatever its size. */
async function mapPdfPagesFromFile<T>(filePath: string, read: (pdfPage: PdfPageProxy, page: number) => Promise<T>) {
  const file = await fs.open(filePath, 'r');
  let readFailure: { error: unknown } | null = null;
  try {
    const { size } = await file.stat();
    const transport = new PDFDataRangeTransport(size, null);
    const loadingTask = getDocument({ range: transport, rangeChunkSize: PDF_TEXT_RANGE_CHUNK_BYTES,
      disableAutoFetch: true, disableStream: true, useWorkerFetch: false });
    transport.requestDataRange = (begin: number, end: number) => {
      const chunk = new Uint8Array(end - begin);
      file.read(chunk, 0, chunk.length, begin).then(({ bytesRead }) => {
        if (bytesRead !== chunk.length) throw new Error('PDF file changed while being read.');
        transport.onDataRange(begin, chunk);
      }).catch((error: unknown) => {
        readFailure ??= { error };
        void loadingTask.destroy().catch(() => undefined);
      });
    };
    return await mapPdfPages(loadingTask, read);
  } catch (error) {
    const failure = readFailure as { error: unknown } | null;
    throw failure ? failure.error : error;
  } finally {
    await file.close();
  }
}

/** Reads every page's text; pdf.js parses in the calling thread, so the main process runs this in a worker. */
export function extractPdfPageTextFromFile(filePath: string): Promise<ExtractedPdfPage[]> {
  return mapPdfPagesFromFile(filePath, readPdfTextPage);
}

async function readMatchPage(pdfPage: PdfPageProxy, page: number): Promise<PdfPageForMatch> {
  const viewport = pdfPage.getViewport({ scale: 1 });
  const content = await pdfPage.getTextContent();
  return {
    geometrySupported: viewport.transform.every((value, index) =>
      Math.abs(value - [1, 0, 0, -1, 0, viewport.height][index]!) < 0.001
    ),
    height: viewport.height,
    items: content.items.filter((item) => 'str' in item).map((item) => ({
      direction: item.dir, height: item.height, str: item.str, transform: item.transform, width: item.width
    })),
    page,
    width: viewport.width
  };
}

/** Reads positioned text items from a file a range at a time, so Readwise highlights can be matched to page geometry. */
export function extractPdfMatchPagesFromFile(filePath: string): Promise<PdfPageForMatch[]> {
  return mapPdfPagesFromFile(filePath, readMatchPage);
}

/** Reads positioned text items from bytes already in memory (a download that was just made). */
export function extractPdfMatchPages(bytes: Uint8Array): Promise<PdfPageForMatch[]> {
  return mapPdfPages(getDocument({ data: toPdfDocumentData(bytes), useWorkerFetch: false }), readMatchPage);
}

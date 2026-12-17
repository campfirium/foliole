import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

import { createPreparedDesktopTextImport } from '../../../../lib/core/import/fingerprint';
import { buildPdfReaderPlaceholder } from '../../../../lib/core/import/pdfReaderPlaceholder';
import type { SelectedImportFile } from '../runtime/selectedFileImportContracts';

/** A picked or downloaded PDF, read a range at a time so its size never has to fit in memory. */
export interface SelectedPdfSource {
  storageKey: string;
  byteLength: number;
  readRange(start: number, end: number): Promise<Uint8Array>;
}

/** The largest piece read at once while fingerprinting. */
export const SELECTED_PDF_READ_BYTES = 4 * 1024 * 1024;

function rangeReader(file: SelectedImportFile) {
  const { slice, size } = file;
  if (slice && size !== undefined) {
    return { byteLength: size, async readRange(start: number, end: number) {
      const bytes = new Uint8Array(await slice.call(file, start, end).arrayBuffer());
      if (bytes.length !== end - start) throw new Error('Import file changed while being read.');
      return bytes;
    } };
  }
  // A file that cannot be sliced is only ever a small in-memory one.
  let whole: Promise<Uint8Array> | undefined;
  return { byteLength: undefined, async readRange(start: number, end: number) {
    whole ??= file.arrayBuffer().then(buffer => new Uint8Array(buffer));
    return (await whole).subarray(start, end);
  } };
}

/** Fingerprints the PDF piece by piece; the attachment keeps the same `<sha256>.pdf` key as a whole-file hash. */
export async function prepareSelectedPdfImport(file: SelectedImportFile, signal?: AbortSignal) {
  const reader = rangeReader(file);
  const byteLength = reader.byteLength ?? (await reader.readRange(0, Number.MAX_SAFE_INTEGER)).length;
  const head = await reader.readRange(0, Math.min(byteLength, 1024));
  if (!new TextDecoder('latin1').decode(head).includes('%PDF-')) {
    throw new Error('The selected file is not a PDF document.');
  }
  const hash = sha256.create();
  for (let offset = 0; offset < byteLength; offset += SELECTED_PDF_READ_BYTES) {
    signal?.throwIfAborted();
    hash.update(await reader.readRange(offset, Math.min(byteLength, offset + SELECTED_PDF_READ_BYTES)));
  }
  signal?.throwIfAborted();
  const name = file.name;
  const prepared = createPreparedDesktopTextImport({
    content: buildPdfReaderPlaceholder(name), kind: 'pdf', fileName: name, filePath: name,
    sourceIdentity: crypto.randomUUID(), sourceTrackingMode: 'untracked', importedAt: new Date().toISOString(),
    ...(file.sourceLocator ? { sourceLocator: file.sourceLocator } : {})
  });
  const pdfSource: SelectedPdfSource = { storageKey: `${bytesToHex(hash.digest())}.pdf`, byteLength, readRange: reader.readRange };
  return { ...prepared, pdfSource };
}

/** The whole PDF at once, for hosts that store a file in one piece (the web Demo). */
export async function readWholeSelectedPdf(source: SelectedPdfSource) {
  return source.readRange(0, source.byteLength);
}

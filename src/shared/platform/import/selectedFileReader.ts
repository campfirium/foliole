import type { EpubArchiveReader } from '../../../../lib/core/import/epub/epubArchive';

import type { SelectedImportFile } from './selectedImportFile';

/** Serves ranges of bytes that are already in memory. */
export function readerOverBytes(bytes: Uint8Array): EpubArchiveReader {
  return { size: bytes.length, read: async (offset, length) => bytes.subarray(offset, offset + length) };
}

/** Reads ranges of the chosen file, so an archive never has to be held whole; a file that cannot be sliced is read once. */
export async function openSelectedFileReader(file: SelectedImportFile): Promise<EpubArchiveReader> {
  const { slice, size } = file;
  if (slice && size !== undefined) {
    return { size, read: async (offset, length) => new Uint8Array(await slice.call(file, offset, offset + length).arrayBuffer()) };
  }
  return readerOverBytes(new Uint8Array(await file.arrayBuffer()));
}

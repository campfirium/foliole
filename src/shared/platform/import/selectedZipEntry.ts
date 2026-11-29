import type { EpubZipEntry } from '../../../../lib/core/import/epub/epubArchive';
import { epubCrc32 } from '../../../../lib/core/import/epub/epubEntryChecksum';

/** Expands one stored or deflated entry, holding it to the declared size and checksum. */
export async function inflateSelectedZipEntry(input: Uint8Array, entry: EpubZipEntry, signal?: AbortSignal) {
  if (entry.method !== 0 && entry.method !== 8) throw new Error('Unsupported EPUB ZIP compression.');
  const stream = new Blob([Uint8Array.from(input)]).stream();
  const reader = (entry.method === 8 ? stream.pipeThrough(new DecompressionStream('deflate-raw')) : stream).getReader();
  const abort = () => { void reader.cancel(signal?.reason).catch(() => undefined); };
  signal?.addEventListener('abort', abort, { once: true });
  const chunks: Uint8Array[] = [];
  let length = 0; let crc = 0;
  try {
    while (true) {
      signal?.throwIfAborted();
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.length;
      if (length > entry.size) throw new Error('EPUB import failed: ZIP output exceeds declared size');
      crc = epubCrc32(chunk.value, crc); chunks.push(chunk.value);
    }
    signal?.throwIfAborted();
    if (length !== entry.size || crc !== entry.crc) throw new Error('EPUB import failed: ZIP size or checksum mismatch');
    const output = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
    return output;
  } finally { signal?.removeEventListener('abort', abort); await reader.cancel(); }
}

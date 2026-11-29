import type { PreparedImportEmbeddedImage } from '../../../../lib/core/import/contract';
import { readEpubArchiveIndex, type EpubZipEntry } from '../../../../lib/core/import/epub/epubArchive';
import type { EpubBookEntries } from '../../../../lib/core/import/epub/epubBookEntries';

import { inflateSelectedZipEntry } from './selectedZipEntry';

export class SelectedEpubArchive extends Map<string, Uint8Array> implements EpubBookEntries {
  private readonly images = new Set<string>();
  constructor(private readonly bytes: Uint8Array, private readonly index: Map<string, EpubZipEntry>, private readonly signal?: AbortSignal) { super(); }
  static async open(bytes: Uint8Array, signal?: AbortSignal) {
    return new SelectedEpubArchive(bytes, await readEpubArchiveIndex({ size: bytes.length,
      read: async (offset, length) => bytes.subarray(offset, offset + length) }), signal);
  }
  image(name: string, metadata: Omit<PreparedImportEmbeddedImage, 'bytes'>) {
    if (!this.index.has(name)) return undefined;
    this.images.add(name);
    const read = () => this.get(name);
    return { ...metadata, get bytes() {
      const bytes = read();
      if (!bytes) throw new Error('EPUB image was not read.');
      return bytes;
    } };
  }
  async readImages() { for (const name of this.images) await this.extract(name); }
  override has(name: string) { return this.index.has(name); }
  async extract(name: string) {
    this.signal?.throwIfAborted();
    const entry = this.index.get(name);
    if (!entry || super.has(name)) return;
    this.set(name, await inflateSelectedZipEntry(this.bytes.subarray(entry.dataOffset, entry.dataOffset + entry.compressedSize),
      entry, this.signal));
  }
}

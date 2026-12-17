import type { PreparedImportEmbeddedImage } from '../../../../lib/core/import/contract';
import { readEpubArchiveIndex, type EpubArchiveReader, type EpubZipEntry } from '../../../../lib/core/import/epub/epubArchive';
import type { EpubBookEntries } from '../../../../lib/core/import/epub/epubBookEntries';

import { readerOverBytes } from './selectedFileReader';
import { inflateSelectedZipEntry } from './selectedZipEntry';

export class SelectedEpubArchive extends Map<string, Uint8Array> implements EpubBookEntries {
  private readonly images = new Set<string>();
  constructor(private readonly reader: EpubArchiveReader, private readonly index: Map<string, EpubZipEntry>, private readonly signal?: AbortSignal) { super(); }
  /** Reads the package through ranges of the file, so the whole archive is never held beside its entries. */
  static async open(source: Uint8Array | EpubArchiveReader, signal?: AbortSignal) {
    const reader = source instanceof Uint8Array ? readerOverBytes(source) : source;
    return new SelectedEpubArchive(reader, await readEpubArchiveIndex(reader), signal);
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
    this.set(name, await inflateSelectedZipEntry(await this.reader.read(entry.dataOffset, entry.compressedSize),
      entry, this.signal));
  }
}

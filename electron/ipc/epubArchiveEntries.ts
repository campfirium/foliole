import { readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { PreparedImportEmbeddedImage } from '../../lib/core/import/contract.js';

import { readEpubArchiveIndex, type EpubZipEntry } from './epubArchive.js';
import { extractEpubEntry } from './epubArchiveExtraction.js';
import { createFileBackedEpubImage } from './epubStagedContent.js';

export class EpubArchiveEntries extends Map<string, Uint8Array> {
  readonly files = new Map<string, string>();
  private readonly extracted = new Set<string>();
  private readonly virtualFiles = new Map<string, string>();
  private constructor(private readonly sourcePath: string, private readonly index: Map<string, EpubZipEntry>, private readonly root: string) {
    super();
    for (const name of index.keys()) this.files.set(name, path.join(root, `entry-${this.files.size}`));
  }
  static async open(filePath: string, root: string) {
    return new EpubArchiveEntries(filePath, await readEpubArchiveIndex(filePath), root);
  }
  async extract(name: string) {
    const entry = this.index.get(name);
    const filePath = this.files.get(name);
    if (!entry || !filePath || this.extracted.has(name)) return;
    await extractEpubEntry(this.sourcePath, entry, filePath);
    this.extracted.add(name);
  }
  virtualImage(name: string, bytes: Uint8Array, metadata: Omit<PreparedImportEmbeddedImage, 'bytes'>) {
    let filePath = this.virtualFiles.get(name);
    if (!filePath) {
      filePath = path.join(this.root, `virtual-${this.virtualFiles.size}`);
      writeFileSync(filePath, bytes, { mode: 0o600 });
      this.virtualFiles.set(name, filePath);
    }
    return createFileBackedEpubImage(metadata, filePath);
  }
  image(name: string, metadata: Omit<PreparedImportEmbeddedImage, 'bytes'>) {
    const filePath = this.files.get(name);
    return filePath ? createFileBackedEpubImage(metadata, filePath) : undefined;
  }
  override get(name: string) {
    const filePath = this.files.get(name);
    if (!filePath || !this.extracted.has(name)) return undefined;
    const available = process.availableMemory() || os.freemem();
    if ((this.index.get(name)?.size ?? 0) > available / 2) {
      throw new Error('EPUB import failed: insufficient available memory for this document');
    }
    return readFileSync(filePath);
  }
  override has(name: string) { return this.index.has(name); }
}

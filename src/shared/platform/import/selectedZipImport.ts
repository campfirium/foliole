import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

import type { NodeResourceReference } from '../../../../lib/core/database/nodeResourceReferences';
import type { PreparedImportRecord } from '../../../../lib/core/import/contract';
import { readEpubArchiveIndex, type EpubArchiveReader, type EpubZipEntry } from '../../../../lib/core/import/epub/epubArchive';
import { createPreparedDesktopTextImport } from '../../../../lib/core/import/fingerprint';
import { localizeImportDataImages } from '../../../../lib/core/import/importDataImages';
import { formatImportImageDegradation, isUnmanagedImportImage, type SkippedImportImage } from '../../../../lib/core/import/importImagePolicy';
import { rewriteImportedImageReferences } from '../../../../lib/core/import/importImageReferences';
import { prepareTextFileImportPayload } from '../../../../lib/core/import/textFilePayload';
import {
  decodeZipEntryName, findZipImageEntry, listZipImportEntries, listZipImportNotes, zipImportNoteKind
} from '../../../../lib/core/import/zipImportEntries';
import { classifyAttachmentBytes } from '../../../../lib/platform/attachmentByteClassification';
import { buildCanonicalAttachmentStorageKey } from '../../../../lib/platform/attachmentResource';
import { canonicalImageBytes } from '../../../../lib/platform/svgSanitizer';

import type { SelectedImportFile } from './selectedImportFile';
import { readImageName, type SelectedSkippedImages } from './selectedSkippedImages';
import { inflateSelectedZipEntry } from './selectedZipEntry';

const MAX_IMAGE_BYTES = 32 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/avif', 'image/bmp', 'image/gif', 'image/jpeg', 'image/png', 'image/svg+xml', 'image/webp']);

/** An attachment whose bytes are read only while it is being written. */
export interface SelectedImportSource { storageKey: string; byteLength: number; read(): Promise<Uint8Array> }
export type SelectedZipImportFailure = 'zip-no-markdown' | 'zip-unreadable';

export class SelectedZipImportError extends Error {
  constructor(readonly code: SelectedZipImportFailure, cause?: unknown) {
    super(`ZIP import failed: ${code}`, { cause });
  }
}

export interface SelectedZipNote { prepared: PreparedImportRecord; resources: NodeResourceReference[] }
export interface SelectedZipImport {
  notes: SelectedZipNote[];
  files: SelectedImportSource[];
  skippedImages: SelectedSkippedImages[];
}

type ImageEntry = { storageKey: string } | { reason: SkippedImportImage['reason'] };

/** Reads ranges of the chosen file; a file that cannot be sliced is read once. */
async function openReader(file: SelectedImportFile): Promise<EpubArchiveReader> {
  const { slice, size } = file;
  if (slice && size !== undefined) {
    return { size, read: async (offset, length) => new Uint8Array(await slice.call(file, offset, offset + length).arrayBuffer()) };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { size: bytes.length, read: async (offset, length) => bytes.subarray(offset, offset + length) };
}

async function openPackage(file: SelectedImportFile, signal?: AbortSignal) {
  const reader = await openReader(file);
  const entries = listZipImportEntries<EpubZipEntry>(await readEpubArchiveIndex(reader, decodeZipEntryName));
  const extract = async (name: string) => {
    signal?.throwIfAborted();
    const entry = entries.get(name)!;
    return inflateSelectedZipEntry(await reader.read(entry.dataOffset, entry.compressedSize), entry, signal);
  };
  return { entries, extract };
}

type ZipPackage = Awaited<ReturnType<typeof openPackage>>;

function createImageIndex(zip: ZipPackage) {
  const seen = new Map<string, ImageEntry>();
  const files = new Map<string, SelectedImportSource>();
  /** Each image is expanded once to check and name it, then dropped until it is written. */
  const add = async (name: string): Promise<ImageEntry> => {
    const existing = seen.get(name);
    if (existing) return existing;
    let result: ImageEntry = { reason: 'unsupported' };
    if (zip.entries.get(name)!.size <= MAX_IMAGE_BYTES) {
      const extracted = await zip.extract(name);
      const bytes = canonicalImageBytes(extracted);
      const mime = classifyAttachmentBytes(bytes);
      const storageKey = IMAGE_TYPES.has(mime) ? buildCanonicalAttachmentStorageKey(bytesToHex(sha256(bytes)), mime) : null;
      if (storageKey) {
        result = { storageKey };
        files.set(storageKey, { storageKey, byteLength: bytes.length, read: async () => canonicalImageBytes(await zip.extract(name)) });
      }
    }
    seen.set(name, result);
    return result;
  };
  return { add, files };
}

async function prepareNote(zip: ZipPackage, images: ReturnType<typeof createImageIndex>, packageName: string,
  noteName: string) {
  const sourceName = noteName.slice(noteName.lastIndexOf('/') + 1);
  const kind = zipImportNoteKind(noteName);
  const source = createPreparedDesktopTextImport({
    ...(await prepareTextFileImportPayload(await zip.extract(noteName), kind)),
    fileName: sourceName, filePath: `${packageName}/${noteName}`, sourceIdentity: crypto.randomUUID(),
    sourceTrackingMode: 'untracked', importedAt: new Date().toISOString(), kind
  });
  const data = localizeImportDataImages(source);
  const { content } = data.prepared;
  const destinations: string[] = [];
  rewriteImportedImageReferences(content, reference => {
    if (isUnmanagedImportImage(reference.destination, reference.syntax)) destinations.push(reference.destination);
    return { status: 'skipped' };
  });
  const found = new Map<string, ImageEntry>();
  for (const destination of destinations) {
    const entryName = findZipImageEntry(zip.entries, noteName, destination);
    found.set(destination, entryName ? await images.add(entryName) : { reason: 'missing' });
  }
  const resources = new Map<string, NodeResourceReference>();
  const skipped = new Map<string, SkippedImportImage>();
  const rewritten = rewriteImportedImageReferences(content, reference => {
    const image = found.get(reference.destination);
    if (!image) return { status: 'skipped' };
    const path = readImageName(reference.destination);
    if ('reason' in image) {
      skipped.set(reference.destination, { path, reason: image.reason });
      return { status: 'error', message: `${image.reason === 'missing' ? 'Missing' : 'Unsupported'} local image: ${path}` };
    }
    resources.set(image.storageKey, { storage_key: image.storageKey,
      original_name: path.split(/[\\/]/).pop() ?? path, role: 'image' });
    return { status: 'imported', storageKey: image.storageKey };
  });
  const degradedReason = [data.prepared.degradedReason, formatImportImageDegradation('markdown', rewritten.degradedMessages)]
    .filter(Boolean).join('; ') || null;
  return {
    note: { prepared: { ...data.prepared, content: rewritten.content, degradedReason },
      resources: [...(data.prepared.localizedImageResources ?? []), ...resources.values()] },
    inlineImages: data.images,
    skipped: skipped.size ? { sourceName, suggestPackage: false, images: [...skipped.values()] } : null
  };
}

/**
 * Reads every Markdown or HTML file of a package and the images beside them, before anything is written.
 * A package that cannot be read completely imports nothing.
 */
export async function prepareSelectedZipImport(file: SelectedImportFile, signal?: AbortSignal): Promise<SelectedZipImport> {
  try {
    const zip = await openPackage(file, signal);
    const images = createImageIndex(zip);
    const result: SelectedZipImport = { notes: [], files: [], skippedImages: [] };
    const inline = new Map<string, SelectedImportSource>();
    for (const noteName of listZipImportNotes(zip.entries)) {
      const { note, inlineImages, skipped } = await prepareNote(zip, images, file.name, noteName);
      if (!note.prepared.content.trim()) continue;
      result.notes.push(note);
      for (const { storageKey, bytes } of inlineImages) {
        inline.set(storageKey, { storageKey, byteLength: bytes.length, read: async () => bytes });
      }
      if (skipped) result.skippedImages.push(skipped);
    }
    if (!result.notes.length) throw new SelectedZipImportError('zip-no-markdown');
    result.files = [...new Map([...inline, ...images.files]).values()];
    return result;
  } catch (error) {
    signal?.throwIfAborted();
    throw error instanceof SelectedZipImportError ? error : new SelectedZipImportError('zip-unreadable', error);
  }
}

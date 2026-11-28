import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

import { rewriteEpubEmbeddedImages } from '../../../../lib/core/import/epub/epubImageReferences';
import { buildRawEpubBook } from '../../../../lib/core/import/epub/epubImportBook';
import { buildEpubRootContent, localizeEpubDataImages, prepareEpubBookNode } from '../../../../lib/core/import/epub/epubPreparedBook';
import type { EpubImportReleaseMode } from '../../../../lib/core/import/epub/epubReadingMode';
import type { EpubSplitDepth, EpubSplitOutline } from '../../../../lib/core/import/epub/epubSplitDepth';
import { describeEpubSplitOutlines, splitRawEpubBook } from '../../../../lib/core/import/epub/epubSplitOutline';
import { createPreparedDesktopTextImport } from '../../../../lib/core/import/fingerprint';
import { classifyAttachmentBytes } from '../../../../lib/platform/attachmentByteClassification';
import { buildCanonicalAttachmentStorageKey } from '../../../../lib/platform/attachmentResource';

import { SelectedEpubArchive } from './selectedEpubArchive';

export interface SelectedEpubSplitChoice {
  mode: EpubImportReleaseMode;
  splitDepth: EpubSplitDepth | null;
}
/** Resolves null when the reader cancels; the book is then not imported. */
export type ChooseEpubSplit = (fileName: string, outlines: EpubSplitOutline[]) => Promise<SelectedEpubSplitChoice | null>;
export class SelectedImportCancelled extends Error {}

export async function prepareSelectedEpubImport(bytes: Uint8Array, name: string, signal?: AbortSignal, chooseSplit?: ChooseEpubSplit) {
  const entries = await SelectedEpubArchive.open(bytes, signal);
  const book = await buildRawEpubBook(entries, name);
  await entries.readImages();
  const outlines = chooseSplit ? describeEpubSplitOutlines(book) : undefined;
  const choice = outlines ? await chooseSplit!(name, outlines) : null;
  if (outlines && !choice) throw new SelectedImportCancelled();
  signal?.throwIfAborted();
  const split = choice && choice.splitDepth !== null ? splitRawEpubBook(book, choice.splitDepth) : null;
  const bookRoot = split?.root ?? {
    content: book.rootContent, degradedReason: book.rootDegradedReason, embeddedImages: book.rootEmbeddedImages
  };
  const importedAt = new Date().toISOString();
  const root = createPreparedDesktopTextImport({ content: buildEpubRootContent(book.title, bookRoot.content),
    degradedReason: bookRoot.degradedReason, fileName: name, filePath: name, importedAt, kind: 'epub',
    sourceIdentity: crypto.randomUUID(), sourceTrackingMode: 'untracked', sourceProfile: 'epub', titleStrategy: 'heading',
    managedEpubImageDestinations: bookRoot.embeddedImages.map(image => image.destination) });
  const sources = new Map<string, { storageKey: string; bytes: Uint8Array }>();
  const localize = async (node: { content: string; embeddedImages: typeof book.rootEmbeddedImages }) => {
    return rewriteEpubEmbeddedImages(node, async image => {
      signal?.throwIfAborted();
      const bytes = image.bytes;
      const mime = classifyAttachmentBytes(bytes);
      const storageKey = mime.startsWith('image/') ? buildCanonicalAttachmentStorageKey(bytesToHex(sha256(bytes)), mime) : null;
      if (!storageKey) return { status: 'error', message: `Unsupported EPUB image: ${image.destination}` };
      sources.set(storageKey, { storageKey, bytes });
      return { status: 'imported', storage_key: storageKey, original_name: image.originalName };
    });
  };
  const localizeInline = <T extends { content: string; degradedReason: string | null }>(source: T) => {
    signal?.throwIfAborted();
    const inline = localizeEpubDataImages(source);
    for (const { storageKey, bytes } of inline.images) sources.set(storageKey, { storageKey, bytes });
    return inline;
  };
  const rootInline = localizeInline(root);
  const rootImages = await localize({ content: rootInline.node.content, embeddedImages: bookRoot.embeddedImages });
  const chapters = [];
  const reasons = [rootInline.node.degradedReason, ...rootImages.degradedMessages];
  for (const [index, raw] of (split?.nodes ?? book.nodes).entries()) {
    const inline = localizeInline(prepareEpubBookNode(raw, index, importedAt));
    const images = await localize(inline.node);
    reasons.push(inline.node.degradedReason, ...images.degradedMessages);
    chapters.push({ ...inline.node, content: images.rewrittenContent,
      resourceReferences: [...inline.resources, ...images.resources] });
  }
  const degradedReason = [...new Set(reasons.filter(Boolean))].join('; ') || null;
  return { ...root, content: rootImages.rewrittenContent, degradedReason,
    ...(choice ? { epubReleaseMode: choice.mode } : {}),
    epubBook: { chapters, resources: [...rootInline.resources, ...rootImages.resources], files: [...sources.values()].sort((a, b) => a.storageKey.localeCompare(b.storageKey)) },
    ...(degradedReason ? { importWarning: 'conversion' as const } : {}) };
}

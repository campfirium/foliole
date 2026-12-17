import type { PreparedImportRecord } from '../../../../lib/core/import/contract';
import { createPreparedDesktopTextImport } from '../../../../lib/core/import/fingerprint';
import { localizeImportDataImages } from '../../../../lib/core/import/importDataImages';
import { resolveImportFileKind } from '../../../../lib/core/import/importFileKind';
import { formatImportImageDegradation, isUnmanagedImportImage, type SkippedImportImage } from '../../../../lib/core/import/importImagePolicy';
import { rewriteImportedImageReferences } from '../../../../lib/core/import/importImageReferences';
import { prepareTextFileImportPayload } from '../../../../lib/core/import/textFilePayload';
import type { ChooseEpubSplit, SelectedImportFile } from '../runtime/selectedFileImportContracts';

import type { prepareSelectedEpubImport } from './selectedEpubImport';
import { openSelectedFileReader } from './selectedFileReader';
import { prepareSelectedPdfImport, type SelectedPdfSource } from './selectedPdfImport';
import { readImageName, type SelectedSkippedImages } from './selectedSkippedImages';

export type { SelectedImportFile } from '../runtime/selectedFileImportContracts';
export type SelectedImportWarning = 'images' | 'conversion';
export const SELECTED_TEXT_IMPORT_ACCEPT = '.txt,.md,.markdown,.html,.htm,.pdf,.epub,.zip,application/epub+zip,application/zip,text/plain,text/markdown,text/html,application/pdf';
export type PreparedSelectedFileImport = PreparedImportRecord & {
  importWarning?: SelectedImportWarning;
  epubBook?: Awaited<ReturnType<typeof prepareSelectedEpubImport>>['epubBook'];
  epubReleaseMode?: Awaited<ReturnType<typeof prepareSelectedEpubImport>>['epubReleaseMode'];
  pdfSource?: SelectedPdfSource;
  inlineImageFiles?: { bytes: Uint8Array; storageKey: string }[];
  skippedImages?: SelectedSkippedImages;
};

/** File objects grant access to the selected bytes, never to an adjacent directory. */
export async function prepareSelectedTextImport(file: SelectedImportFile, signal?: AbortSignal,
  chooseEpubSplit?: ChooseEpubSplit): Promise<PreparedSelectedFileImport> {
  const kind = resolveImportFileKind(file.name.slice(file.name.lastIndexOf('.')));
  // A PDF is read a piece at a time; it is the one kind whose size is unbounded in practice.
  if (kind === 'pdf') return prepareSelectedPdfImport(file, signal);
  // An EPUB is a ZIP package: its entries are read by range, so the archive is never held whole beside them.
  if (kind === 'epub') {
    const reader = await openSelectedFileReader(file);
    signal?.throwIfAborted();
    return (await import('./selectedEpubImport')).prepareSelectedEpubImport(reader, file.name, signal, chooseEpubSplit);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal?.throwIfAborted();
  const payload = await prepareTextFileImportPayload(bytes, kind);
  const source = createPreparedDesktopTextImport({
    ...payload, fileName: file.name, filePath: file.name,
    sourceIdentity: crypto.randomUUID(), sourceTrackingMode: 'untracked',
    importedAt: new Date().toISOString(), kind
  });
  const { prepared: localized, images } = localizeImportDataImages(source);
  const prepared = { ...localized, ...(images.length ? { inlineImageFiles: images } : {}) };
  if (kind === 'text') {
    return prepared.degradedReason === source.degradedReason ? prepared : { ...prepared, importWarning: 'conversion' };
  }
  const missing = new Map<string, SkippedImportImage>();
  const rewritten = rewriteImportedImageReferences(prepared.content, reference => {
    if (!isUnmanagedImportImage(reference.destination, reference.syntax)) return { status: 'skipped' };
    missing.set(reference.destination, { path: readImageName(reference.destination), reason: 'missing' });
    return { status: 'error', message: `Missing local image: ${reference.destination}` };
  });
  const reason = formatImportImageDegradation(kind, rewritten.degradedMessages);
  const degradedReason = [prepared.degradedReason, reason].filter(Boolean).join('; ') || null;
  const importWarning: SelectedImportWarning | undefined = reason ? 'images' : degradedReason ? 'conversion' : undefined;
  const skippedImages = missing.size
    ? { sourceName: file.name, suggestPackage: kind === 'markdown', images: [...missing.values()] } : null;
  return { ...prepared, content: rewritten.content, degradedReason, ...(importWarning ? { importWarning } : {}),
    ...(skippedImages ? { skippedImages } : {}) };
}

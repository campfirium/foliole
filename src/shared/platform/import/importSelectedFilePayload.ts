import type { EpubSplitOutline } from '../../../../lib/core/import/epub/epubSplitDepth';
import { isImportKind, type RuntimeImportedTextFile, type RuntimeUnsupportedImportFile } from '../importRuntimePayloads';

/** A Kindle's file of highlights, whose books are chosen from a list instead. */
export interface RuntimeKindleClippingsFile {
  fileName: string;
  filePath: string;
  kindleClippings: true;
}

export type RuntimeSelectedImportFile = RuntimeImportedTextFile | RuntimeKindleClippingsFile | RuntimeUnsupportedImportFile;

export function toRuntimeImportedTextFile(value: unknown): RuntimeSelectedImportFile | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const payload = value as Record<string, unknown>;
  if (payload.unsupported === true && typeof payload.file_name === 'string') {
    return { fileName: payload.file_name, unsupported: true };
  }
  if (payload.kindle_clippings === true && typeof payload.file_name === 'string' && typeof payload.file_path === 'string') {
    return { fileName: payload.file_name, filePath: payload.file_path, kindleClippings: true };
  }
  if (
    typeof payload.file_name !== 'string' ||
    typeof payload.file_path !== 'string' ||
    typeof payload.content !== 'string' ||
    !isImportKind(payload.kind)
  ) {
    return null;
  }
  return {
    content: payload.content,
    ...(Array.isArray(payload.epub_outlines) ? { epubOutlines: payload.epub_outlines as EpubSplitOutline[] } : {}),
    fileName: payload.file_name,
    filePath: payload.file_path,
    kind: payload.kind
  };
}

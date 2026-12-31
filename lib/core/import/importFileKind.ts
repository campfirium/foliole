import type { ImportSourceKind } from './contract.js';

const KINDS_BY_EXTENSION: Readonly<Record<string, ImportSourceKind>> = {
  '.txt': 'text', '.md': 'markdown', '.markdown': 'markdown', '.html': 'html', '.htm': 'html',
  '.epub': 'epub', '.pdf': 'pdf'
};

/** Formats each way of importing accepts, as shown to the user when a file is refused. */
export const IMPORT_FORMATS = {
  clipboard: 'Markdown, HTML, TXT, EPUB, PDF, PNG, JPG, WebP, GIF, AVIF, BMP, SVG',
  file: 'Markdown, HTML, TXT, EPUB, PDF, ZIP'
} as const;

export class UnsupportedImportFormatError extends Error {}

export function resolveImportFileKind(extension: string): ImportSourceKind {
  const kind = KINDS_BY_EXTENSION[extension.toLowerCase()];
  if (!kind) throw new UnsupportedImportFormatError(`unsupported import file extension: ${extension || '(none)'}`);
  return kind;
}

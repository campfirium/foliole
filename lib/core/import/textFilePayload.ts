import type { ImportSourceKind } from './contract.js';
import { decodeHtmlFile } from './decodeHtmlFile.js';
import { decodeTextFile } from './decodeTextFile.js';
import { convertHtmlToMarkdownCompatible, formatHtmlConversionDegradedReason } from './htmlToMarkdownCompatible.js';
import { resolvePresentationMathConverter, type PresentationMathConverter } from './presentationMathConverter.js';

export type TextFileImportKind = Extract<ImportSourceKind, 'text' | 'markdown' | 'html'>;

export function toTextFileImportPayload(content: string, kind: TextFileImportKind, mathConverter?: PresentationMathConverter, compactLists = false) {
  const normalized = content.replace(/^\uFEFF/u, '');
  if (kind !== 'html') return { content: normalized, degradedReason: null };
  const converted = convertHtmlToMarkdownCompatible(normalized, { compactLists, mathConverter, pageImport: true });
  return { content: converted.content, degradedReason: formatHtmlConversionDegradedReason(converted.warnings) };
}

function decodeTextFileImport(bytes: Uint8Array, kind: TextFileImportKind) {
  // Markdown uses the desktop UTF-8 reader; TXT and HTML keep their stricter encoding rules.
  return kind === 'html' ? decodeHtmlFile(bytes)
    : kind === 'text' ? decodeTextFile(bytes) : new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
}

/** Decodes and converts a file, first loading the MathML converter when its formulas need one. */
export async function prepareTextFileImportPayload(bytes: Uint8Array, kind: TextFileImportKind) {
  const content = decodeTextFileImport(bytes, kind);
  const mathConverter = kind === 'html' ? await resolvePresentationMathConverter(content) : undefined;
  return toTextFileImportPayload(content, kind, mathConverter);
}

/** Marks an import left on an anchor; later imports need them to tell its highlights from the user's own. */
export interface AnchorImportMarkers {
  origin?: 'imported';
  /** The text a Readwise highlight was last matched against in its PDF. */
  pdfMatchText?: string;
  /** The marked text as the imported file had it, kept while its place in the book is unknown. */
  sourceText?: string;
}

export function readAnchorImportMarkers(value: { origin?: unknown; pdfMatchText?: unknown; sourceText?: unknown }): AnchorImportMarkers {
  return {
    ...(value.origin === 'imported' ? { origin: 'imported' as const } : {}),
    ...(typeof value.pdfMatchText === 'string' ? { pdfMatchText: value.pdfMatchText } : {}),
    ...(typeof value.sourceText === 'string' ? { sourceText: value.sourceText } : {})
  };
}

/** Marks an import left on an anchor; later imports need them to tell its highlights from the user's own. */
export interface AnchorImportMarkers {
  origin?: 'imported';
  /** The text a Readwise highlight was last matched against in its PDF. */
  pdfMatchText?: string;
}

export function readAnchorImportMarkers(value: { origin?: unknown; pdfMatchText?: unknown }): AnchorImportMarkers {
  return {
    ...(value.origin === 'imported' ? { origin: 'imported' as const } : {}),
    ...(typeof value.pdfMatchText === 'string' ? { pdfMatchText: value.pdfMatchText } : {})
  };
}

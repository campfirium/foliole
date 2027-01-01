/** Where the reading device had a marked text. Only the order and distances of these numbers mean anything. */
export interface AnchorSourcePlace {
  at: number;
  unit: 'location' | 'page';
}

/** Marks an import left on an anchor; later imports need them to tell its highlights from the user's own. */
export interface AnchorImportMarkers {
  origin?: 'imported';
  /** The text a Readwise highlight was last matched against in its PDF. */
  pdfMatchText?: string;
  /** The marked text as the imported file had it, kept while its place in the book is unknown. */
  sourceText?: string;
  /** Kept as long as the text has no place in the book. */
  sourcePlace?: AnchorSourcePlace;
}

function readSourcePlace(value: unknown): AnchorSourcePlace | null {
  const { at, unit } = (value ?? {}) as { at?: unknown; unit?: unknown };
  return typeof at === 'number' && Number.isFinite(at) && (unit === 'location' || unit === 'page') ? { at, unit } : null;
}

export function readAnchorImportMarkers(value: {
  origin?: unknown; pdfMatchText?: unknown; sourcePlace?: unknown; sourceText?: unknown;
}): AnchorImportMarkers {
  const sourcePlace = readSourcePlace(value.sourcePlace);
  return {
    ...(sourcePlace ? { sourcePlace } : {}),
    ...(value.origin === 'imported' ? { origin: 'imported' as const } : {}),
    ...(typeof value.pdfMatchText === 'string' ? { pdfMatchText: value.pdfMatchText } : {}),
    ...(typeof value.sourceText === 'string' ? { sourceText: value.sourceText } : {})
  };
}

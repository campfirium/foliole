/**
 * Drawings written straight into a chapter's markup have no file in the book. They are given a name next to
 * the chapter and kept here, keyed by the book's entries, so every step that later collects the chapter's
 * images (including the one that splits a chapter into sections) finds the same bytes.
 */
const inlineSvgByEntries = new WeakMap<object, Map<string, Uint8Array>>();

export function registerInlineEpubSvg(entries: object, archivePath: string, bytes: Uint8Array) {
  let known = inlineSvgByEntries.get(entries);
  if (!known) {
    known = new Map();
    inlineSvgByEntries.set(entries, known);
  }
  known.set(archivePath, bytes);
}

export function readInlineEpubSvg(entries: object, archivePath: string) {
  return inlineSvgByEntries.get(entries)?.get(archivePath);
}

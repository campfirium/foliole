import { PDFArray, PDFDict, PDFDocument, PDFRawStream, PDFRef, type PDFObject } from 'pdf-lib';

import { isImage } from './pdfCompressImagePlacement';
import { name } from './pdfCompressImageSource';

export function hasDigitalSignature(doc: PDFDocument) {
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    const dict = object instanceof PDFDict ? object : object instanceof PDFRawStream ? object.dict : null;
    if (!dict) continue;
    if (dict.lookup(name('Type')) === name('Sig') || dict.lookup(name('FT')) === name('Sig')) return true;
  }
  return false;
}

export function softMaskRefs(doc: PDFDocument) {
  const masks = new Set<string>();
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const mask = object.dict.get(name('SMask'));
    if (mask instanceof PDFRef) masks.add(mask.toString());
  }
  return masks;
}

/** Every image becomes an empty form, so existing `Do` operators draw nothing and the page stays white. */
export function dropImages(doc: PDFDocument) {
  let removed = 0;
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (!isImage(object)) continue;
    doc.context.assign(ref, doc.context.stream(new Uint8Array(0), {
      BBox: [0, 0, 0, 0],
      Subtype: 'Form',
      Type: 'XObject'
    }));
    removed += 1;
  }
  return removed;
}

/** OCR layers (Tesseract, OCRmyPDF, Internet Archive) draw their hidden text with a font that has no real glyphs. */
const GLYPHLESS_FONT_NAME = /GlyphLess|Occulta/i;

/**
 * Once text-only reveals that hidden text, a glyphless font program renders every word as a filled box.
 * Dropping the program lets each reader substitute a real font, so the recognized words show as text.
 */
export function dropGlyphlessFontPrograms(doc: PDFDocument) {
  let dropped = 0;
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict) || object.lookup(name('Type')) !== name('FontDescriptor')) continue;
    if (!GLYPHLESS_FONT_NAME.test(String(object.lookup(name('FontName')) ?? ''))) continue;
    for (const key of ['FontFile', 'FontFile2', 'FontFile3']) {
      if (object.has(name(key))) {
        object.delete(name(key));
        dropped += 1;
      }
    }
  }
  return dropped;
}

function referencesIn(object: PDFObject | undefined, found: PDFRef[]) {
  if (object instanceof PDFRef) found.push(object);
  else if (object instanceof PDFDict) for (const value of object.values()) referencesIn(value, found);
  else if (object instanceof PDFArray) for (const value of object.asArray()) referencesIn(value, found);
  else if (object instanceof PDFRawStream) referencesIn(object.dict, found);
}

/** Compresses streams stored without any filter (such as uncompressed XMP metadata) without deleting them. */
export function deflateUnfilteredStreams(doc: PDFDocument) {
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.dict.has(name('Filter')) || object.contents.length < 1024) continue;
    const next = doc.context.flateStream(object.contents);
    for (const [key, value] of object.dict.entries()) {
      if (key !== name('Length') && key !== name('Filter') && key !== name('DecodeParms')) next.dict.set(key, value);
    }
    if (next.contents.length < object.contents.length) doc.context.assign(ref, next);
  }
}

/** Drops objects nothing reaches any more, such as the metadata of removed or replaced images. */
export function removeUnreachableObjects(doc: PDFDocument) {
  const { trailerInfo } = doc.context;
  const pending: PDFRef[] = [];
  for (const root of [trailerInfo.Root, trailerInfo.Info, trailerInfo.Encrypt, trailerInfo.ID]) referencesIn(root, pending);
  const reached = new Set<string>();
  while (pending.length) {
    const ref = pending.pop()!;
    if (reached.has(ref.toString())) continue;
    reached.add(ref.toString());
    referencesIn(doc.context.lookup(ref), pending);
  }
  for (const [ref] of doc.context.enumerateIndirectObjects()) {
    if (!reached.has(ref.toString())) doc.context.delete(ref);
  }
}

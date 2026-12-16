import { PDFDocument, PDFNumber, PDFRawStream, PDFRef } from 'pdf-lib';

import { decodeContent, isImage, pageContentRefs, pageImages, type ImagePlacementInches } from './pdfCompressImagePlacement';
import { imageSource, isMonochromeImage, name, numberOf, type PdfCompressImageSource } from './pdfCompressImageSource';
import {
  deflateUnfilteredStreams,
  dropGlyphlessFontPrograms,
  dropImages,
  hasDigitalSignature,
  removeUnreachableObjects,
  softMaskRefs
} from './pdfCompressStructure';
import { scanTextStream } from './pdfCompressTextStream';

export type { PdfCompressImageSource, PdfCompressPixels } from './pdfCompressImageSource';
export { undoPngPredictor } from './pdfCompressImageSource';

/** The three choices in the Compress PDF panel; page count and page sizes never change. */
export type PdfCompressMode = 'optimize' | 'smaller' | 'textOnly';

export const PDF_COMPRESS_MODES: readonly PdfCompressMode[] = ['optimize', 'smaller', 'textOnly'];

/** Standard e-book reading ceiling: 150 dpi at JPEG quality 75 (only images above 1.1x are downsampled). */
export const PDF_COMPRESS_SMALLER_DPI = 150;
export const PDF_COMPRESS_JPEG_QUALITY = 0.75;

export interface PdfCompressImageCodec {
  /** Returns JPEG bytes for the source scaled to the target size, or null when the codec cannot read it. */
  transcode(
    source: PdfCompressImageSource,
    target: { height: number; quality: number; width: number }
  ): Promise<Uint8Array | null>;
}

export interface PdfCompressStats {
  alreadyBelowTargetCount: number;
  colorGrayBytes: number;
  imageCount: number;
  keptOriginalCount: number;
  monochromeBytes: number;
  monochromeCount: number;
  textPageCount: number;
}

export type PdfCompressBlockedReason = 'encrypted' | 'signed';

export interface PdfCompressOutcome {
  blockedReason?: PdfCompressBlockedReason;
  bytes: Uint8Array;
  /** Whether the document has enough searchable text for text-only mode. */
  hasText: boolean;
  /** Whether the file held invisible (scanned-book OCR) text that text-only makes visible. */
  hadInvisibleText: boolean;
  /** 1-based pages that draw at least one image: the only pages a compression can change. */
  imagePages: number[];
  imagesChanged: number;
  pageCount: number;
  stats: PdfCompressStats;
}

function emptyStats(): PdfCompressStats {
  return {
    alreadyBelowTargetCount: 0,
    colorGrayBytes: 0,
    imageCount: 0,
    keptOriginalCount: 0,
    monochromeBytes: 0,
    monochromeCount: 0,
    textPageCount: 0
  };
}

function effectiveImageDpi(width: number, height: number, placement: ImagePlacementInches) {
  const widthDpi = placement.widthInches > 0 ? width / placement.widthInches : 0;
  const heightDpi = placement.heightInches > 0 ? height / placement.heightInches : 0;
  return Math.max(widthDpi, heightDpi);
}

async function downsampleImage(
  doc: PDFDocument,
  ref: PDFRef,
  stream: PDFRawStream,
  placement: ImagePlacementInches,
  codec: PdfCompressImageCodec,
  stats: PdfCompressStats
) {
  const dict = stream.dict;
  const width = numberOf(dict, 'Width');
  const height = numberOf(dict, 'Height');
  if (!width || !height) return false;
  let source: PdfCompressImageSource | null;
  try { source = imageSource(stream, width, height); } catch { source = null; }
  if (!source) return false;

  const currentDpi = effectiveImageDpi(width, height, placement);
  if (currentDpi <= PDF_COMPRESS_SMALLER_DPI * 1.1) {
    stats.alreadyBelowTargetCount += 1;
    return false;
  }
  const scale = PDF_COMPRESS_SMALLER_DPI / currentDpi;
  const target = {
    height: Math.max(1, Math.floor(height * scale)),
    quality: PDF_COMPRESS_JPEG_QUALITY,
    width: Math.max(1, Math.floor(width * scale))
  };
  const jpeg = await codec.transcode(source, target);
  if (!jpeg || jpeg.length >= stream.contents.length) {
    stats.keptOriginalCount += 1;
    return false;
  }

  const next = dict.clone(doc.context);
  next.set(name('Filter'), name('DCTDecode'));
  next.set(name('Width'), PDFNumber.of(target.width));
  next.set(name('Height'), PDFNumber.of(target.height));
  next.set(name('ColorSpace'), name('DeviceRGB'));
  next.set(name('BitsPerComponent'), PDFNumber.of(8));
  next.set(name('Length'), PDFNumber.of(jpeg.length));
  next.delete(name('DecodeParms'));
  next.delete(name('SMaskInData'));
  doc.context.assign(ref, PDFRawStream.of(next, jpeg));
  return true;
}

function latin1Bytes(text: string) {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index) & 0xff;
  return bytes;
}

function rewriteContentStream(doc: PDFDocument, ref: PDFRef, stream: PDFRawStream, rewritten: string) {
  const next = doc.context.flateStream(latin1Bytes(rewritten));
  for (const [key, value] of stream.dict.entries()) {
    if (key !== name('Length') && key !== name('Filter') && key !== name('DecodeParms')) next.dict.set(key, value);
  }
  doc.context.assign(ref, next);
}

/** Scans pages (and reachable Form XObjects) for text; with `reveal`, turns hidden OCR `3 Tr` into `0 Tr`. */
function scanDocumentText(doc: PDFDocument, formRefs: Set<PDFRef>, reveal: boolean) {
  let textPageCount = 0;
  let hadInvisibleText = false;
  const visited = new Set<string>();
  for (const page of doc.getPages()) {
    let pageHasText = false;
    for (const ref of pageContentRefs(doc, page.node)) {
      const stream = doc.context.lookup(ref);
      if (!(stream instanceof PDFRawStream)) continue;
      let text: string;
      try { text = decodeContent(stream); } catch { continue; }
      const scanned = scanTextStream(text, reveal && !visited.has(ref.toString()));
      visited.add(ref.toString());
      if (scanned.hasText) pageHasText = true;
      if (scanned.hadInvisibleText) hadInvisibleText = true;
      if (scanned.rewritten !== null) rewriteContentStream(doc, ref, stream, scanned.rewritten);
    }
    if (pageHasText) textPageCount += 1;
  }
  for (const ref of formRefs) {
    if (visited.has(ref.toString())) continue;
    const stream = doc.context.lookup(ref);
    if (!(stream instanceof PDFRawStream)) continue;
    let text: string;
    try { text = decodeContent(stream); } catch { continue; }
    const scanned = scanTextStream(text, reveal);
    if (scanned.hadInvisibleText) hadInvisibleText = true;
    if (scanned.rewritten !== null) rewriteContentStream(doc, ref, stream, scanned.rewritten);
  }
  const pageCount = doc.getPageCount();
  const hasText = pageCount <= 5 ? textPageCount > 0 : textPageCount > 0 && textPageCount / pageCount >= 0.1;
  return { hadInvisibleText, hasText, textPageCount };
}

function tallyImages(doc: PDFDocument, masks: Set<string>, stats: PdfCompressStats) {
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (!isImage(object) || masks.has(ref.toString())) continue;
    stats.imageCount += 1;
    if (isMonochromeImage(object.dict)) {
      stats.monochromeCount += 1;
      stats.monochromeBytes += object.contents.length;
    } else {
      stats.colorGrayBytes += object.contents.length;
    }
  }
}

export async function compressPdf(
  input: Uint8Array,
  mode: PdfCompressMode,
  codec: PdfCompressImageCodec
): Promise<PdfCompressOutcome> {
  const doc = await PDFDocument.load(input, { ignoreEncryption: true, throwOnInvalidObject: false, updateMetadata: false });
  const stats = emptyStats();
  if (doc.isEncrypted || hasDigitalSignature(doc)) {
    return {
      blockedReason: doc.isEncrypted ? 'encrypted' : 'signed',
      bytes: input,
      hadInvisibleText: false,
      hasText: false,
      imagePages: [],
      imagesChanged: 0,
      pageCount: doc.getPageCount(),
      stats
    };
  }
  const images = pageImages(doc);
  const masks = softMaskRefs(doc);
  tallyImages(doc, masks, stats);
  let imagesChanged = 0;
  const textScan = scanDocumentText(doc, images.formRefs, mode === 'textOnly');
  stats.textPageCount = textScan.textPageCount;
  if (mode === 'textOnly') {
    imagesChanged = dropImages(doc);
    dropGlyphlessFontPrograms(doc);
  } else if (mode === 'smaller') {
    for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
      const placement = images.placements.get(ref.toString());
      if (!isImage(object) || masks.has(ref.toString()) || !placement) continue;
      if (await downsampleImage(doc, ref, object, placement, codec, stats)) imagesChanged += 1;
    }
  }
  removeUnreachableObjects(doc);
  deflateUnfilteredStreams(doc);
  const bytes = await doc.save({ addDefaultPage: false, updateFieldAppearances: false, useObjectStreams: true });
  return {
    bytes,
    hadInvisibleText: textScan.hadInvisibleText,
    hasText: textScan.hasText,
    imagePages: images.pages,
    imagesChanged,
    pageCount: doc.getPageCount(),
    stats
  };
}

import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  type PDFObject
} from 'pdf-lib';

/** The three choices in the Compress PDF panel; page count and page sizes never change. */
export type PdfCompressMode = 'dpi200' | 'dpi100' | 'textOnly';

export const PDF_COMPRESS_MODES: readonly PdfCompressMode[] = ['dpi200', 'dpi100', 'textOnly'];

export const PDF_COMPRESS_JPEG_QUALITY = 0.85;

/** Raw pixels handed to the codec: 8 bits per component, gray or RGB, no alpha. */
export interface PdfCompressPixels {
  channels: 1 | 3;
  data: Uint8Array;
  height: number;
  width: number;
}

export interface PdfCompressImageCodec {
  /**
   * Returns JPEG bytes for the source scaled to the target size, or null when the codec cannot read it.
   * `source` is either JPEG bytes or raw pixels.
   */
  transcode(
    source: { jpeg: Uint8Array } | { pixels: PdfCompressPixels },
    target: { height: number; quality: number; width: number }
  ): Promise<Uint8Array | null>;
}

export interface PdfCompressOutcome {
  bytes: Uint8Array;
  /** Whether any page draws text; a pure scan has none, so the text-only choice would be blank. */
  hasText: boolean;
  /** Whether the file held invisible (scanned-book OCR) text that text-only makes visible. */
  hadInvisibleText: boolean;
  /** 1-based pages that draw at least one image: the only pages a compression can change. */
  imagePages: number[];
  imagesChanged: number;
  pageCount: number;
}

const DPI_BY_MODE: Record<Exclude<PdfCompressMode, 'textOnly'>, number> = { dpi100: 100, dpi200: 200 };

function name(value: string) {
  return PDFName.of(value);
}

function filterNames(dict: PDFDict) {
  const filter = dict.lookup(name('Filter'));
  if (filter instanceof PDFName) return [filter.asString()];
  if (filter instanceof PDFArray) {
    return filter.asArray().map((entry) => (entry instanceof PDFName ? entry.asString() : '?'));
  }
  return [];
}

function numberOf(dict: PDFDict, key: string) {
  const value = dict.lookup(name(key));
  return value instanceof PDFNumber ? value.asNumber() : null;
}

function isImage(object: PDFObject | undefined): object is PDFRawStream {
  return object instanceof PDFRawStream && object.dict.lookup(name('Subtype')) === name('Image');
}

/** Gray or RGB color spaces this engine can re-encode as JPEG; anything else stays as it is. */
function componentCount(dict: PDFDict): 1 | 3 | null {
  const space = dict.lookup(name('ColorSpace'));
  if (space === name('DeviceGray')) return 1;
  if (space === name('DeviceRGB')) return 3;
  if (space instanceof PDFArray && space.lookup(0) === name('ICCBased')) {
    const profile = space.lookup(1);
    const count = profile instanceof PDFRawStream ? numberOf(profile.dict, 'N') : null;
    return count === 1 ? 1 : count === 3 ? 3 : null;
  }
  return null;
}

function rawPixels(stream: PDFRawStream, channels: 1 | 3, width: number, height: number): PdfCompressPixels | null {
  const parms = stream.dict.lookup(name('DecodeParms'));
  if (parms instanceof PDFDict && (numberOf(parms, 'Predictor') ?? 1) > 1) return null;
  const data = decodePDFRawStream(stream).decode();
  if (data.length < width * height * channels) return null;
  return { channels, data, height, width };
}

/**
 * Width in inches of the first page that draws each image, keyed by the image's object number,
 * and the pages that draw any image.
 */
function pageImages(doc: PDFDocument) {
  const widths = new Map<string, number>();
  const pages: number[] = [];
  doc.getPages().forEach((page, index) => {
    const inches = page.getMediaBox().width / 72;
    const xObjects = page.node.Resources()?.lookup(name('XObject'));
    if (!(xObjects instanceof PDFDict)) return;
    let drawsImage = false;
    for (const value of xObjects.values()) {
      if (!(value instanceof PDFRef) || !isImage(doc.context.lookup(value))) continue;
      drawsImage = true;
      if (!widths.has(value.toString())) widths.set(value.toString(), inches);
    }
    if (drawsImage) pages.push(index + 1);
  });
  return { pages, widths };
}

function softMaskRefs(doc: PDFDocument) {
  const masks = new Set<string>();
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const mask = object.dict.get(name('SMask'));
    if (mask instanceof PDFRef) masks.add(mask.toString());
  }
  return masks;
}

async function downsampleImage(
  doc: PDFDocument,
  ref: PDFRef,
  stream: PDFRawStream,
  inches: number,
  dpi: number,
  codec: PdfCompressImageCodec
) {
  const dict = stream.dict;
  const filters = filterNames(dict);
  const width = numberOf(dict, 'Width');
  const height = numberOf(dict, 'Height');
  const channels = componentCount(dict);
  if (!width || !height || !channels) return false;
  if (dict.lookup(name('ImageMask'))?.toString() === 'true' || numberOf(dict, 'BitsPerComponent') !== 8) return false;
  if (dict.has(name('Decode')) || filters.some((filter) => filter.includes('JBIG2') || filter.includes('JPX'))) return false;

  let source: { jpeg: Uint8Array } | { pixels: PdfCompressPixels } | null = null;
  if (filters.length === 1 && filters[0] === '/DCTDecode') source = { jpeg: stream.contents };
  else if (filters.length === 0 || (filters.length === 1 && filters[0] === '/FlateDecode')) {
    let pixels: PdfCompressPixels | null;
    try { pixels = rawPixels(stream, channels, width, height); } catch { pixels = null; }
    source = pixels ? { pixels } : null;
  }
  if (!source) return false;

  const currentDpi = inches > 0 ? width / inches : dpi;
  const scale = currentDpi > dpi * 1.1 ? dpi / currentDpi : 1;
  const target = {
    height: Math.max(1, Math.floor(height * scale)),
    quality: PDF_COMPRESS_JPEG_QUALITY,
    width: Math.max(1, Math.floor(width * scale))
  };
  const jpeg = await codec.transcode(source, target);
  if (!jpeg || jpeg.length >= stream.contents.length) return false;

  const next = dict.clone(doc.context);
  next.set(name('Filter'), name('DCTDecode'));
  next.set(name('Width'), PDFNumber.of(target.width));
  next.set(name('Height'), PDFNumber.of(target.height));
  next.set(name('ColorSpace'), name('DeviceRGB'));
  next.set(name('BitsPerComponent'), PDFNumber.of(8));
  next.set(name('Length'), PDFNumber.of(jpeg.length));
  next.delete(name('DecodeParms'));
  doc.context.assign(ref, PDFRawStream.of(next, jpeg));
  return true;
}

function pageContentRefs(doc: PDFDocument) {
  const refs: PDFRef[] = [];
  for (const page of doc.getPages()) {
    const contents = page.node.get(name('Contents'));
    if (contents instanceof PDFRef) refs.push(contents);
    else if (contents instanceof PDFArray) {
      for (const entry of contents.asArray()) if (entry instanceof PDFRef) refs.push(entry);
    }
  }
  return refs;
}

function decodeContent(stream: PDFRawStream) {
  const bytes = decodePDFRawStream(stream).decode();
  let text = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return text;
}

function latin1Bytes(text: string) {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index) & 0xff;
  return bytes;
}

const TEXT_SHOW = /(?:^|[\s\])>])(?:Tj|TJ|'|")(?=[\s]|$)/;
const INVISIBLE_TEXT_MODE = /(^|[\s])3(\s+Tr)(?=[\s]|$)/g;

/** Scans page content for text; with `reveal`, rewrites invisible OCR text (`3 Tr`) as visible fill text. */
function scanPageText(doc: PDFDocument, reveal: boolean) {
  let hasText = false;
  let hadInvisibleText = false;
  for (const ref of new Set(pageContentRefs(doc))) {
    const stream = doc.context.lookup(ref);
    if (!(stream instanceof PDFRawStream)) continue;
    let text: string;
    try { text = decodeContent(stream); } catch { continue; }
    if (TEXT_SHOW.test(text)) hasText = true;
    INVISIBLE_TEXT_MODE.lastIndex = 0;
    if (!INVISIBLE_TEXT_MODE.test(text)) continue;
    hadInvisibleText = true;
    if (reveal) doc.context.assign(ref, doc.context.flateStream(latin1Bytes(text.replace(INVISIBLE_TEXT_MODE, '$10$2'))));
  }
  return { hadInvisibleText, hasText };
}

/** Every image becomes an empty form, so existing `Do` operators draw nothing and the page stays white. */
function dropImages(doc: PDFDocument) {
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

function referencesIn(object: PDFObject | undefined, found: PDFRef[]) {
  if (object instanceof PDFRef) found.push(object);
  else if (object instanceof PDFDict) for (const value of object.values()) referencesIn(value, found);
  else if (object instanceof PDFArray) for (const value of object.asArray()) referencesIn(value, found);
  else if (object instanceof PDFRawStream) referencesIn(object.dict, found);
}

/** Compresses streams stored without any filter, such as XMP metadata, as the test scripts' save did. */
function deflateUnfilteredStreams(doc: PDFDocument) {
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
function removeUnreachableObjects(doc: PDFDocument) {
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

export async function compressPdf(
  input: Uint8Array,
  mode: PdfCompressMode,
  codec: PdfCompressImageCodec
): Promise<PdfCompressOutcome> {
  const doc = await PDFDocument.load(input, { throwOnInvalidObject: false, updateMetadata: false });
  let imagesChanged = 0;
  let textScan: { hadInvisibleText: boolean; hasText: boolean };
  const images = pageImages(doc);
  if (mode === 'textOnly') {
    textScan = scanPageText(doc, true);
    imagesChanged = dropImages(doc);
  } else {
    textScan = scanPageText(doc, false);
    const dpi = DPI_BY_MODE[mode];
    const widths = images.widths;
    const masks = softMaskRefs(doc);
    for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
      const key = ref.toString();
      if (!isImage(object) || masks.has(key) || !widths.has(key)) continue;
      if (await downsampleImage(doc, ref, object, widths.get(key) ?? 0, dpi, codec)) imagesChanged += 1;
    }
  }
  removeUnreachableObjects(doc);
  deflateUnfilteredStreams(doc);
  const bytes = await doc.save({ addDefaultPage: false, updateFieldAppearances: false, useObjectStreams: true });
  return { bytes, imagePages: images.pages, imagesChanged, pageCount: doc.getPageCount(), ...textScan };
}

import { decodePDFRawStream, PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib';

/** Raw pixels handed to the codec: 8 bits per component, gray, RGB or CMYK, no alpha. */
export interface PdfCompressPixels {
  channels: 1 | 3 | 4;
  data: Uint8Array;
  height: number;
  width: number;
}

/**
 * An image as the codec receives it. JPEG and JPEG 2000 arrive encoded (a CMYK JPEG needs PDF color
 * handling the browser does not do); everything else arrives as raw pixels.
 */
export type PdfCompressImageSource =
  | { bytes: Uint8Array; cmyk: boolean; kind: 'jpeg' }
  | { bytes: Uint8Array; kind: 'jpx' }
  | { kind: 'pixels'; pixels: PdfCompressPixels };

export function name(value: string) {
  return PDFName.of(value);
}

export function filterNames(dict: PDFDict) {
  const filter = dict.lookup(name('Filter'));
  if (filter instanceof PDFName) return [filter.asString()];
  if (filter instanceof PDFArray) {
    return filter.asArray().map((entry) => (entry instanceof PDFName ? entry.asString() : '?'));
  }
  return [];
}

export function numberOf(dict: PDFDict, key: string) {
  const value = dict.lookup(name(key));
  return value instanceof PDFNumber ? value.asNumber() : null;
}

/** Gray, RGB or CMYK color spaces this engine can re-encode as JPEG; anything else stays as it is. */
function componentCount(dict: PDFDict): 1 | 3 | 4 | null {
  const space = dict.lookup(name('ColorSpace'));
  if (space === name('DeviceGray')) return 1;
  if (space === name('DeviceRGB')) return 3;
  if (space === name('DeviceCMYK')) return 4;
  if (space instanceof PDFArray && space.lookup(0) === name('ICCBased')) {
    const profile = space.lookup(1);
    const count = profile instanceof PDFRawStream ? numberOf(profile.dict, 'N') : null;
    return count === 1 || count === 3 || count === 4 ? count : null;
  }
  return null;
}

function decodeParmsAt(dict: PDFDict, index: number) {
  const parms = dict.lookup(name('DecodeParms'));
  if (parms instanceof PDFArray) {
    const entry = parms.lookup(index);
    return entry instanceof PDFDict ? entry : null;
  }
  return index === 0 && parms instanceof PDFDict ? parms : null;
}

/** Inflates the Flate layers in front of the image's own encoding, e.g. a JPEG wrapped in Flate. */
function inflateLayers(stream: PDFRawStream, layers: number) {
  let bytes = stream.contents;
  for (let index = 0; index < layers; index += 1) {
    const wrapper = PDFDict.withContext(stream.dict.context);
    wrapper.set(name('Filter'), name('FlateDecode'));
    bytes = decodePDFRawStream(PDFRawStream.of(wrapper, bytes)).decode();
  }
  return bytes;
}

function paeth(left: number, up: number, upLeft: number) {
  const estimate = left + up - upLeft;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toUpLeft = Math.abs(estimate - upLeft);
  if (toLeft <= toUp && toLeft <= toUpLeft) return left;
  return toUp <= toUpLeft ? up : upLeft;
}

/** Undoes PNG row predictors (Predictor 10–15): each row starts with its own filter byte. */
export function undoPngPredictor(data: Uint8Array, bytesPerPixel: number, rowBytes: number, rows: number) {
  const output = new Uint8Array(rowBytes * rows);
  for (let row = 0; row < rows; row += 1) {
    const start = row * (rowBytes + 1);
    if (start + rowBytes >= data.length + 1) return null;
    const filter = data[start]!;
    const target = row * rowBytes;
    for (let column = 0; column < rowBytes; column += 1) {
      const raw = data[start + 1 + column] ?? 0;
      const left = column >= bytesPerPixel ? output[target + column - bytesPerPixel]! : 0;
      const up = row > 0 ? output[target - rowBytes + column]! : 0;
      const upLeft = row > 0 && column >= bytesPerPixel ? output[target - rowBytes + column - bytesPerPixel]! : 0;
      const predicted = filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1
        : filter === 4 ? paeth(left, up, upLeft) : 0;
      output[target + column] = (raw + predicted) & 0xff;
    }
  }
  return output;
}

function rawPixels(stream: PDFRawStream, channels: 1 | 3 | 4, width: number, height: number): PdfCompressPixels | null {
  const filters = filterNames(stream.dict);
  const parms = filters.length ? decodeParmsAt(stream.dict, filters.length - 1) : null;
  const predictor = parms ? numberOf(parms, 'Predictor') ?? 1 : 1;
  let data = decodePDFRawStream(stream).decode();
  if (predictor >= 10) {
    const parmColors = numberOf(parms!, 'Colors') ?? 1;
    const parmBits = numberOf(parms!, 'BitsPerComponent') ?? 8;
    const columns = numberOf(parms!, 'Columns') ?? 1;
    if (parmColors !== channels || parmBits !== 8 || columns !== width) return null;
    const undone = undoPngPredictor(data, channels, width * channels, height);
    if (!undone) return null;
    data = undone;
  } else if (predictor > 1) {
    return null;
  }
  if (data.length < width * height * channels) return null;
  return { channels, data, height, width };
}

/** True for 1-bit / monochrome scan images (JBIG2, CCITT, ImageMask) that must never be downsampled. */
export function isMonochromeImage(dict: PDFDict) {
  if (dict.lookup(name('ImageMask'))?.toString() === 'true') return true;
  if (numberOf(dict, 'BitsPerComponent') === 1) return true;
  const filters = filterNames(dict);
  return filters.includes('/JBIG2Decode') || filters.includes('/CCITTFaxDecode');
}

/** What to hand the codec for one image stream, or null when the engine leaves the image alone. */
export function imageSource(stream: PDFRawStream, width: number, height: number): PdfCompressImageSource | null {
  const dict = stream.dict;
  if (isMonochromeImage(dict)) return null;
  if (dict.has(name('SMask')) || dict.has(name('Mask'))) return null;
  const filters = filterNames(dict);
  const last = filters.at(-1);
  const leading = filters.slice(0, -1);
  if (leading.some((filter) => filter !== '/FlateDecode')) return null;
  if (dict.has(name('Decode'))) return null;
  const channels = componentCount(dict);
  if (last === '/JPXDecode') {
    if (dict.has(name('SMaskInData'))) return null;
    return { bytes: inflateLayers(stream, leading.length), kind: 'jpx' };
  }
  if (!channels || numberOf(dict, 'BitsPerComponent') !== 8) return null;
  if (last === '/DCTDecode') {
    return { bytes: inflateLayers(stream, leading.length), cmyk: channels === 4, kind: 'jpeg' };
  }
  if (last !== undefined && last !== '/FlateDecode') return null;
  let pixels: PdfCompressPixels | null;
  try { pixels = rawPixels(stream, channels, width, height); } catch { pixels = null; }
  return pixels ? { kind: 'pixels', pixels } : null;
}

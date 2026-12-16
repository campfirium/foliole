import { decodePDFRawStream, PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';

import {
  compressPdf,
  PDF_COMPRESS_JPEG_QUALITY,
  type PdfCompressImageCodec,
  type PdfCompressImageSource,
  undoPngPredictor
} from './pdfCompressEngine';

/** One letter page (8.5 × 11 in) drawing a gray image at the given pixel dimensions and optional OCR text. */
async function scannedPage(options: { height?: number; literal3Tr?: boolean; text: boolean; width?: number }) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const width = options.width ?? 2550; // 300 dpi across 8.5 in
  const height = options.height ?? 3300;
  const pixels = new Uint8Array(width * height).fill(200);
  const image = doc.context.register(doc.context.flateStream(pixels, {
    BitsPerComponent: 8, ColorSpace: 'DeviceGray', Height: height, Subtype: 'Image', Type: 'XObject', Width: width
  }));
  page.node.setXObject(PDFName.of('Im0'), image);
  const font = await doc.embedFont('Helvetica');
  page.node.setFontDictionary(PDFName.of('F0'), font.ref);
  const literal = options.literal3Tr ? 'BT /F0 12 Tf 72 680 Td (Example 3 Tr stays literal) Tj ET\n' : '';
  const text = options.text ? 'BT /F0 12 Tf 3 Tr 72 700 Td (Alice) Tj ET\n' : '';
  page.node.set(PDFName.of('Contents'), doc.context.register(
    doc.context.flateStream(`q 612 0 0 792 0 0 cm /Im0 Do Q\n${text}${literal}`)
  ));
  return doc.save();
}

/** One letter page drawing a 2550 × 3300 px (300 dpi) image stored as given. */
async function pageWithImage(contents: Uint8Array, dict: Record<string, unknown>, options?: { jpegInFlate?: boolean }) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const fields = { BitsPerComponent: 8, Height: 3300, Subtype: 'Image', Type: 'XObject', Width: 2550, ...dict };
  const stream = options?.jpegInFlate ? doc.context.flateStream(contents, fields) : doc.context.stream(contents, fields);
  if (options?.jpegInFlate) {
    stream.dict.set(PDFName.of('Filter'), doc.context.obj([PDFName.of('FlateDecode'), PDFName.of('DCTDecode')]));
  }
  page.node.setXObject(PDFName.of('Im0'), doc.context.register(stream));
  page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream('q 612 0 0 792 0 0 cm /Im0 Do Q\n')));
  return doc.save();
}

function recordingCodec(output = new Uint8Array(64).fill(1)) {
  const calls: Array<{ height: number; quality: number; width: number }> = [];
  const sources: PdfCompressImageSource[] = [];
  const codec: PdfCompressImageCodec = {
    transcode: async (source, target) => {
      sources.push(source);
      calls.push({ height: target.height, quality: target.quality, width: target.width });
      return output;
    }
  };
  return { calls, codec, sources };
}

async function images(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  return doc.context.enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter((object): object is PDFRawStream => object instanceof PDFRawStream &&
      object.dict.lookup(PDFName.of('Subtype')) === PDFName.of('Image'));
}

async function pageText(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  const contents = doc.getPage(0).node.lookup(PDFName.of('Contents'));
  if (!(contents instanceof PDFRawStream)) throw new Error('expected one raw content stream');
  return new TextDecoder('latin1').decode(decodePDFRawStream(contents).decode());
}

describe('compressPdf', () => {
  it('smaller never calls the image codec on an image-free PDF and still compresses unfiltered metadata streams losslessly', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    const xmp = `<x:xmpmeta>${'metadata '.repeat(500)}</x:xmpmeta>`;
    const metaRef = doc.context.register(doc.context.stream(xmp, { Subtype: 'XML', Type: 'Metadata' }));
    doc.catalog.set(PDFName.of('Metadata'), metaRef);
    const input = await doc.save({ useObjectStreams: false });

    const { calls, codec } = recordingCodec();
    const outcome = await compressPdf(input, 'smaller', codec);

    expect(calls).toEqual([]);
    expect(outcome.bytes.length).toBeLessThan(input.length);
    const loaded = await PDFDocument.load(outcome.bytes);
    expect(loaded.catalog.lookup(PDFName.of('Metadata'))).toBeInstanceOf(PDFRawStream);
  });

  it('smaller downsamples images above 150 dpi to 150 dpi at quality 75 and keeps page geometry', async () => {
    const { calls, codec } = recordingCodec();
    const outcome = await compressPdf(await scannedPage({ text: true }), 'smaller', codec);

    expect(calls).toEqual([{ height: 1650, quality: PDF_COMPRESS_JPEG_QUALITY, width: 1275 }]);
    expect(outcome).toMatchObject({ hasText: true, imagePages: [1], imagesChanged: 1, pageCount: 1 });
    const doc = await PDFDocument.load(outcome.bytes);
    expect(doc.getPage(0).getSize()).toEqual({ height: 792, width: 612 });
    const [image] = await images(outcome.bytes);
    expect(image?.dict.lookup(PDFName.of('Filter'))).toBe(PDFName.of('DCTDecode'));
    expect(image?.dict.get(PDFName.of('Width'))?.toString()).toBe('1275');
  });

  it('leaves the original bytes untouched, so one worker can run every tier on the same copy', async () => {
    const input = await scannedPage({ text: true });
    const before = input.slice();
    for (const mode of ['textOnly', 'smaller'] as const) {
      await compressPdf(input, mode, recordingCodec().codec);
    }
    expect(input).toEqual(before);
    const { calls } = recordingCodec();
    expect((await compressPdf(input, 'smaller', recordingCodec().codec)).imagesChanged).toBe(1);
    expect(calls).toEqual([]);
  });

  it('skips images already at or below 1.1x the 150 dpi target instead of re-encoding them', async () => {
    const { calls, codec } = recordingCodec();
    const outcome = await compressPdf(await scannedPage({ height: 1700, text: false, width: 1300 }), 'smaller', codec);
    expect(calls).toEqual([]);
    expect(outcome.stats.alreadyBelowTargetCount).toBe(1);
  });

  it('keeps an image whose new encoding is not smaller', async () => {
    const { codec } = recordingCodec(new Uint8Array(10_000_000));
    const outcome = await compressPdf(await scannedPage({ text: false }), 'smaller', codec);
    expect(outcome.imagesChanged).toBe(0);
    expect(outcome.stats.keptOriginalCount).toBe(1);
    const [image] = await images(outcome.bytes);
    expect(image?.dict.lookup(PDFName.of('Filter'))).toBe(PDFName.of('FlateDecode'));
  });
});

describe('compressPdf safety guards', () => {
  it('skips images that carry an SMask so alpha transparency is never corrupted', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([612, 792]);
    const mask = doc.context.register(doc.context.flateStream(new Uint8Array(100), {
      BitsPerComponent: 8, ColorSpace: 'DeviceGray', Height: 10, Subtype: 'Image', Type: 'XObject', Width: 10
    }));
    const main = doc.context.register(doc.context.flateStream(new Uint8Array(2550 * 3300).fill(180), {
      BitsPerComponent: 8, ColorSpace: 'DeviceGray', Height: 3300, SMask: mask, Subtype: 'Image', Type: 'XObject', Width: 2550
    }));
    page.node.setXObject(PDFName.of('Im0'), main);
    page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream('q 612 0 0 792 0 0 cm /Im0 Do Q\n')));

    const { calls, codec } = recordingCodec();
    const outcome = await compressPdf(await doc.save(), 'smaller', codec);
    expect(calls).toEqual([]);
    expect(outcome.imagesChanged).toBe(0);
  });

  it('skips monochrome JBIG2 scans and records them in stats', async () => {
    const { calls, codec } = recordingCodec();
    const outcome = await compressPdf(
      await pageWithImage(new Uint8Array(4000).fill(1), { BitsPerComponent: 1, ColorSpace: 'DeviceGray', Filter: 'JBIG2Decode' }),
      'smaller', codec
    );
    expect(calls).toEqual([]);
    expect(outcome.stats.monochromeCount).toBe(1);
    expect(outcome.stats.monochromeBytes).toBe(4000);
  });

  it('blocks digitally signed PDFs instead of invalidating the signature', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    const sig = doc.context.register(doc.context.obj({ Filter: 'Adobe.PPKLite', Type: 'Sig' }));
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [sig] }));
    const input = await doc.save();

    const outcome = await compressPdf(input, 'smaller', recordingCodec().codec);
    expect(outcome.blockedReason).toBe('signed');
    expect(outcome.bytes).toBe(input);
  });
});

describe('compressPdf text only', () => {
  it('text only removes every image and reveals 3 Tr without touching literal strings', async () => {
    const { calls, codec } = recordingCodec();
    const outcome = await compressPdf(await scannedPage({ literal3Tr: true, text: true }), 'textOnly', codec);

    expect(calls).toEqual([]);
    expect(outcome).toMatchObject({ hadInvisibleText: true, hasText: true, pageCount: 1 });
    expect(await images(outcome.bytes)).toEqual([]);
    const content = await pageText(outcome.bytes);
    expect(content).toContain('0 Tr');
    expect(content).toContain('(Example 3 Tr stays literal)');
  });

  it('drops the glyphless OCR font program so revealed text renders as words, not filled boxes', async () => {
    const doc = await PDFDocument.load(await scannedPage({ text: true }));
    const program = doc.context.register(doc.context.flateStream(new Uint8Array(300), {}));
    const descriptor = doc.context.register(doc.context.obj({ FontFile2: program, FontName: 'GlyphLessFont', Type: 'FontDescriptor' }));
    doc.catalog.set(PDFName.of('TestDescriptor'), descriptor);
    const outcome = await compressPdf(await doc.save(), 'textOnly', recordingCodec().codec);

    const saved = await PDFDocument.load(outcome.bytes);
    const kept = saved.catalog.lookup(PDFName.of('TestDescriptor'));
    expect(kept).toBeInstanceOf(PDFDict);
    expect((kept as PDFDict).has(PDFName.of('FontFile2'))).toBe(false);
  });

  it('treats a mostly-scanned book with text on only one cover page as having no usable text layer', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont('Helvetica');
    for (let i = 0; i < 12; i += 1) {
      const page = doc.addPage([612, 792]);
      if (i === 0) {
        page.node.setFontDictionary(PDFName.of('F0'), font.ref);
        page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream('BT /F0 12 Tf (Cover) Tj ET')));
      }
    }
    const outcome = await compressPdf(await doc.save(), 'textOnly', recordingCodec().codec);
    expect(outcome.hasText).toBe(false);
    expect(outcome.stats.textPageCount).toBe(1);
  });
});

describe('compressPdf image formats', () => {
  it('reads a JPEG wrapped in Flate, as scanned exam papers store it', async () => {
    const jpeg = Uint8Array.from({ length: 5000 }, (_, index) => (index * 7919) % 251);
    const { calls, codec, sources } = recordingCodec();

    const outcome = await compressPdf(
      await pageWithImage(jpeg, { ColorSpace: 'DeviceGray' }, { jpegInFlate: true }), 'smaller', codec);

    expect(sources).toEqual([{ bytes: jpeg, cmyk: false, kind: 'jpeg' }]);
    expect(calls).toEqual([{ height: 1650, quality: PDF_COMPRESS_JPEG_QUALITY, width: 1275 }]);
    expect(outcome.imagesChanged).toBe(1);
  });

  it('hands JPEG 2000 scans to the codec', async () => {
    const jpx = new Uint8Array(9000).fill(3);
    const { codec, sources } = recordingCodec();

    const outcome = await compressPdf(await pageWithImage(jpx, { ColorSpace: 'DeviceRGB', Filter: 'JPXDecode' }), 'smaller', codec);

    expect(sources).toEqual([{ bytes: jpx, kind: 'jpx' }]);
    expect(outcome.imagesChanged).toBe(1);
  });

  it('marks CMYK JPEGs for PDF color handling', async () => {
    const { codec, sources } = recordingCodec();
    const page = await pageWithImage(new Uint8Array(4000).fill(9), { ColorSpace: 'DeviceCMYK', Filter: 'DCTDecode' });
    await compressPdf(page, 'smaller', codec);
    expect(sources).toMatchObject([{ cmyk: true, kind: 'jpeg' }]);
  });

  it('undoes PNG row predictors before handing pixels over', () => {
    const encoded = new Uint8Array([1, 10, 20, 30, 5, 5, 5, 2, 1, 1, 1, 2, 2, 2]);
    expect(Array.from(undoPngPredictor(encoded, 3, 6, 2) ?? [])).toEqual([10, 20, 30, 15, 25, 35, 11, 21, 31, 17, 27, 37]);
  });
});

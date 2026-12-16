import { decodePDFRawStream, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';

import { compressPdf, type PdfCompressImageCodec } from './pdfCompressEngine';

/** One letter page (8.5 in wide) that draws a 1700 px gray image (200 dpi) and invisible OCR text. */
async function scannedPage(options: { text: boolean }) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const width = 1700;
  const height = 2200;
  const pixels = new Uint8Array(width * height).fill(200);
  const image = doc.context.register(doc.context.flateStream(pixels, {
    BitsPerComponent: 8, ColorSpace: 'DeviceGray', Height: height, Subtype: 'Image', Type: 'XObject', Width: width
  }));
  page.node.setXObject(PDFName.of('Im0'), image);
  const font = await doc.embedFont('Helvetica');
  page.node.setFontDictionary(PDFName.of('F0'), font.ref);
  const text = options.text ? 'BT /F0 12 Tf 3 Tr 72 700 Td (Alice) Tj ET\n' : '';
  page.node.set(PDFName.of('Contents'), doc.context.register(
    doc.context.flateStream(`q 612 0 0 792 0 0 cm /Im0 Do Q\n${text}`)
  ));
  return doc.save();
}

function recordingCodec(output = new Uint8Array(64).fill(1)) {
  const calls: Array<{ height: number; width: number }> = [];
  const codec: PdfCompressImageCodec = {
    transcode: async (_source, target) => {
      calls.push({ height: target.height, width: target.width });
      return output;
    }
  };
  return { calls, codec };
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
  it('scales images above the target dpi to it and keeps pages and page sizes', async () => {
    const { calls, codec } = recordingCodec();
    const outcome = await compressPdf(await scannedPage({ text: true }), 'dpi100', codec);

    expect(calls).toEqual([{ height: 1100, width: 850 }]);
    expect(outcome).toMatchObject({ hasText: true, imagePages: [1], imagesChanged: 1, pageCount: 1 });
    const doc = await PDFDocument.load(outcome.bytes);
    expect(doc.getPage(0).getSize()).toEqual({ height: 792, width: 612 });
    const [image] = await images(outcome.bytes);
    expect(image?.dict.lookup(PDFName.of('Filter'))).toBe(PDFName.of('DCTDecode'));
    expect(image?.dict.get(PDFName.of('Width'))?.toString()).toBe('850');
  });

  it('leaves an image within 1.1 times the target dpi at its size', async () => {
    const { calls, codec } = recordingCodec();
    await compressPdf(await scannedPage({ text: false }), 'dpi200', codec);
    expect(calls).toEqual([{ height: 2200, width: 1700 }]);
  });

  it('keeps an image whose new encoding is not smaller', async () => {
    const { codec } = recordingCodec(new Uint8Array(10_000_000));
    const outcome = await compressPdf(await scannedPage({ text: false }), 'dpi100', codec);
    expect(outcome.imagesChanged).toBe(0);
    const [image] = await images(outcome.bytes);
    expect(image?.dict.lookup(PDFName.of('Filter'))).toBe(PDFName.of('FlateDecode'));
  });

  it('text only removes every image and makes invisible scanned text visible', async () => {
    const { calls, codec } = recordingCodec();
    const outcome = await compressPdf(await scannedPage({ text: true }), 'textOnly', codec);

    expect(calls).toEqual([]);
    expect(outcome).toMatchObject({ hadInvisibleText: true, hasText: true, pageCount: 1 });
    expect(await images(outcome.bytes)).toEqual([]);
    expect(await pageText(outcome.bytes)).toContain('0 Tr');
    expect(await pageText(outcome.bytes)).not.toContain('3 Tr');
  });

  it('reports a pure scan as having no text', async () => {
    const outcome = await compressPdf(await scannedPage({ text: false }), 'textOnly', recordingCodec().codec);
    expect(outcome).toMatchObject({ hadInvisibleText: false, hasText: false });
  });
});

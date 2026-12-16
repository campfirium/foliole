import { PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';

import { compressPdf, type PdfCompressImageCodec } from './pdfCompressEngine';
import { forEachXObjectDraw, IDENTITY_MATRIX } from './pdfCompressImagePlacement';

describe('forEachXObjectDraw', () => {
  it('tracks the matrix through q, Q and cm and passes over strings and inline images', () => {
    const draws: Array<[string, number]> = [];
    const content = [
      'q 2 0 0 2 0 0 cm (a\\) Q) Tj q 100 0 0 50 10 10 cm /Im0 Do Q Q',
      'BI /W 2 /H 1 ID \u0000Q cm Do\u0001 EI',
      '/Im1 Do'
    ].join('\n');
    forEachXObjectDraw(content, IDENTITY_MATRIX, (name, matrix) => draws.push([name, matrix[0]]));
    expect(draws).toEqual([['Im0', 200], ['Im1', 1]]);
  });
});

describe('compressPdf image placement', () => {
  it('measures dpi by the size an image is drawn at, not by the page width', async () => {
    // A 1000 px image drawn 2.5 inches wide on a letter page is 400 dpi; across the page it would read 118 dpi.
    const doc = await PDFDocument.create();
    const page = doc.addPage([612, 792]);
    const pixels = Uint8Array.from({ length: 1000 * 800 }, (_, index) => (index * 7919) % 251);
    page.node.setXObject(PDFName.of('Im0'), doc.context.register(doc.context.flateStream(pixels, {
      BitsPerComponent: 8, ColorSpace: 'DeviceGray', Height: 800, Subtype: 'Image', Type: 'XObject', Width: 1000
    })));
    page.node.set(PDFName.of('Contents'), doc.context.register(
      doc.context.flateStream('q 180 0 0 144 72 600 cm /Im0 Do Q\n')
    ));
    const calls: Array<{ width: number }> = [];
    const codec: PdfCompressImageCodec = {
      transcode: async (_source, target) => {
        calls.push({ width: target.width });
        return new Uint8Array(16);
      }
    };

    await compressPdf(await doc.save(), 'dpi200', codec);

    expect(calls).toEqual([{ width: 500 }]);
  });
});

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
  it('measures dpi by the drawn size (both axes), not by the page width', async () => {
    // 1000 × 800 px drawn 2.5 × 2 inches on a letter page = 400 dpi -> scales to 150 dpi (375 × 300).
    const doc = await PDFDocument.create();
    const page = doc.addPage([612, 792]);
    const pixels = Uint8Array.from({ length: 1000 * 800 }, (_, index) => (index * 7919) % 251);
    page.node.setXObject(PDFName.of('Im0'), doc.context.register(doc.context.flateStream(pixels, {
      BitsPerComponent: 8, ColorSpace: 'DeviceGray', Height: 800, Subtype: 'Image', Type: 'XObject', Width: 1000
    })));
    page.node.set(PDFName.of('Contents'), doc.context.register(
      doc.context.flateStream('q 180 0 0 144 72 600 cm /Im0 Do Q\n')
    ));
    const calls: Array<{ height: number; width: number }> = [];
    const codec: PdfCompressImageCodec = {
      transcode: async (_source, target) => {
        calls.push({ height: target.height, width: target.width });
        return new Uint8Array(16);
      }
    };

    await compressPdf(await doc.save(), 'smaller', codec);

    expect(calls).toEqual([{ height: 300, width: 375 }]);
  });

  it('respects vertical dpi when an image is stretched asymmetrically', async () => {
    // 600 × 1200 px drawn 4 × 2 inches: width is 150 dpi, height is 600 dpi -> max is 600 dpi -> scales 1/4 to 150 × 300.
    const doc = await PDFDocument.create();
    const page = doc.addPage([612, 792]);
    const pixels = Uint8Array.from({ length: 600 * 1200 }, (_, index) => (index * 3571) % 251);
    page.node.setXObject(PDFName.of('Im0'), doc.context.register(doc.context.flateStream(pixels, {
      BitsPerComponent: 8, ColorSpace: 'DeviceGray', Height: 1200, Subtype: 'Image', Type: 'XObject', Width: 600
    })));
    page.node.set(PDFName.of('Contents'), doc.context.register(
      doc.context.flateStream('q 288 0 0 144 72 600 cm /Im0 Do Q\n')
    ));
    const calls: Array<{ height: number; width: number }> = [];
    const codec: PdfCompressImageCodec = {
      transcode: async (_source, target) => {
        calls.push({ height: target.height, width: target.width });
        return new Uint8Array(16);
      }
    };

    await compressPdf(await doc.save(), 'smaller', codec);

    expect(calls).toEqual([{ height: 300, width: 150 }]);
  });
});

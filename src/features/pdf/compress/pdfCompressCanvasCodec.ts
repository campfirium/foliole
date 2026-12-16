import { JpegImage, JpxImage } from 'pdfjs-dist/image_decoders/pdf.image_decoders.mjs';

import type { PdfCompressImageCodec, PdfCompressImageSource, PdfCompressPixels } from './pdfCompressEngine';

/** Points pdf.js's JPEG 2000 decoder at the OpenJPEG module served with the app's other pdf.js resources. */
export function configurePdfCompressDecoders(wasmUrl: string) {
  JpxImage.setOptions({ useWasm: true, useWorkerFetch: true, wasmUrl });
}

function rgbaFrom(pixels: PdfCompressPixels) {
  const rgba = new Uint8ClampedArray(pixels.width * pixels.height * 4);
  const { channels, data } = pixels;
  for (let source = 0, target = 0; target < rgba.length; source += channels, target += 4) {
    if (channels === 4) {
      const black = 255 - data[source + 3]!;
      rgba[target] = ((255 - data[source]!) * black) / 255;
      rgba[target + 1] = ((255 - data[source + 1]!) * black) / 255;
      rgba[target + 2] = ((255 - data[source + 2]!) * black) / 255;
    } else {
      rgba[target] = data[source]!;
      rgba[target + 1] = data[source + (channels === 3 ? 1 : 0)]!;
      rgba[target + 2] = data[source + (channels === 3 ? 2 : 0)]!;
    }
    rgba[target + 3] = 255;
  }
  return new ImageData(rgba, pixels.width, pixels.height);
}

function pixelsFrom(data: Uint8Array | Uint8ClampedArray, width: number, height: number): PdfCompressPixels | null {
  const channels = data.length / (width * height);
  return channels === 1 || channels === 3 || channels === 4
    ? { channels, data: new Uint8Array(data.buffer, data.byteOffset, data.length), height, width }
    : null;
}

/** Decodes a JPEG 2000 image, letting OpenJPEG skip the resolution levels the target does not need. */
async function jpxPixels(bytes: Uint8Array, targetWidth: number) {
  const properties = JpxImage.parseImageProperties(bytes);
  if (properties.componentsCount !== 1 && properties.componentsCount !== 3) return null;
  const reducePower = Math.max(0, Math.min(5, Math.floor(Math.log2(properties.width / targetWidth))));
  const data = await JpxImage.instance.decode(bytes, { numComponents: properties.componentsCount, reducePower });
  const scale = 2 ** reducePower;
  return pixelsFrom(data, Math.ceil(properties.width / scale), Math.ceil(properties.height / scale));
}

/** A CMYK JPEG from a PDF needs pdf.js's color handling; browsers would invert or reject it. */
function cmykJpegPixels(bytes: Uint8Array) {
  const image = new JpegImage();
  image.parse(bytes);
  const data = image.getData({ forceRGB: true, height: image.height, isSourcePDF: true, width: image.width });
  return pixelsFrom(data, image.width, image.height);
}

async function bitmapFrom(source: PdfCompressImageSource, targetWidth: number) {
  if (source.kind === 'jpeg' && !source.cmyk) {
    return createImageBitmap(new Blob([source.bytes as BlobPart], { type: 'image/jpeg' }));
  }
  const pixels = source.kind === 'pixels' ? source.pixels
    : source.kind === 'jpx' ? await jpxPixels(source.bytes, targetWidth)
      : cmykJpegPixels(source.bytes);
  return pixels ? createImageBitmap(rgbaFrom(pixels)) : null;
}

/** Browser image codecs in a worker: decode, scale and encode JPEG without blocking any window. */
export const pdfCompressCanvasCodec: PdfCompressImageCodec = {
  async transcode(source, target) {
    let bitmap: ImageBitmap | null;
    try {
      bitmap = await bitmapFrom(source, target.width);
    } catch {
      return null;
    }
    if (!bitmap) return null;
    try {
      const canvas = new OffscreenCanvas(target.width, target.height);
      const context = canvas.getContext('2d');
      if (!context) return null;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, target.width, target.height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, target.width, target.height);
      const blob = await canvas.convertToBlob({ quality: target.quality, type: 'image/jpeg' });
      return new Uint8Array(await blob.arrayBuffer());
    } finally {
      bitmap.close();
    }
  }
};

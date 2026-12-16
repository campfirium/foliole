import type { PdfCompressImageCodec, PdfCompressPixels } from './pdfCompressEngine';

function rgbaFrom(pixels: PdfCompressPixels) {
  const rgba = new Uint8ClampedArray(pixels.width * pixels.height * 4);
  for (let source = 0, target = 0; target < rgba.length; source += pixels.channels, target += 4) {
    rgba[target] = pixels.data[source]!;
    rgba[target + 1] = pixels.data[source + (pixels.channels === 3 ? 1 : 0)]!;
    rgba[target + 2] = pixels.data[source + (pixels.channels === 3 ? 2 : 0)]!;
    rgba[target + 3] = 255;
  }
  return new ImageData(rgba, pixels.width, pixels.height);
}

/** Browser image codecs in a worker: decode, scale and encode JPEG without blocking any window. */
export const pdfCompressCanvasCodec: PdfCompressImageCodec = {
  async transcode(source, target) {
    let bitmap: ImageBitmap;
    try {
      bitmap = 'jpeg' in source
        ? await createImageBitmap(new Blob([source.jpeg as BlobPart], { type: 'image/jpeg' }))
        : await createImageBitmap(rgbaFrom(source.pixels));
    } catch {
      return null;
    }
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

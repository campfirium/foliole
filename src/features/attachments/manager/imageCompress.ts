export const IMAGE_COMPRESS_QUALITY = 0.8;

/** Animated GIFs and vector images would lose what makes them what they are, so they are not compressed. */
export function isCompressibleImage(storageKey: string) {
  return /\.(jpe?g|png|webp|bmp|tiff?|heic|avif)$/i.test(storageKey);
}

function hasTransparency(pixels: Uint8ClampedArray) {
  for (let index = 3; index < pixels.length; index += 4) if (pixels[index]! < 255) return true;
  return false;
}

/** Re-encodes an image at its own size: JPEG when opaque, WebP when it has transparency. */
export async function compressImageBytes(original: ArrayBuffer): Promise<Uint8Array | null> {
  const bitmap = await createImageBitmap(new Blob([original]));
  try {
    const { height, width } = bitmap;
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, width, height);
    const transparent = hasTransparency(context.getImageData(0, 0, width, height).data);
    const blob = await canvas.convertToBlob({ quality: IMAGE_COMPRESS_QUALITY, type: transparent ? 'image/webp' : 'image/jpeg' });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    bitmap.close();
  }
}

/** The longest edge a compressed image keeps; larger photos are scaled down to it. */
export const IMAGE_COMPRESS_MAX_EDGE = 2560;
export const IMAGE_COMPRESS_QUALITY = 0.8;

/** Animated GIFs and vector images would lose what makes them what they are, so they are not compressed. */
export function isCompressibleImage(storageKey: string) {
  return /\.(jpe?g|png|webp|bmp|tiff?|heic|avif)$/i.test(storageKey);
}

export function scaledSize(width: number, height: number, maxEdge = IMAGE_COMPRESS_MAX_EDGE) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { height: Math.max(1, Math.round(height * scale)), width: Math.max(1, Math.round(width * scale)) };
}

function hasTransparency(pixels: Uint8ClampedArray) {
  for (let index = 3; index < pixels.length; index += 4) if (pixels[index]! < 255) return true;
  return false;
}

/** Re-encodes an image at most IMAGE_COMPRESS_MAX_EDGE wide or tall: JPEG when opaque, WebP when it has transparency. */
export async function compressImageBytes(original: ArrayBuffer): Promise<Uint8Array | null> {
  const bitmap = await createImageBitmap(new Blob([original]));
  try {
    const { height, width } = scaledSize(bitmap.width, bitmap.height);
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

export const IMAGE_COMPRESS_QUALITY = 0.8;

/** GIFs and vector images would lose what makes them what they are, so they are not compressed. */
export function isCompressibleImage(storageKey: string) {
  return /\.(jpe?g|png|webp|bmp|tiff?|heic|avif)$/i.test(storageKey);
}

/** The first of the given chunk names found in the header bytes, if any. */
function firstChunk(bytes: Uint8Array, names: readonly string[], limit = 65536) {
  const end = Math.min(bytes.length, limit) - 4;
  for (let index = 0; index <= end; index += 1) {
    const name = String.fromCharCode(bytes[index]!, bytes[index + 1]!, bytes[index + 2]!, bytes[index + 3]!);
    if (names.includes(name)) return name;
  }
  return null;
}

/** Animated WebP and PNG would come out as their first frame, so they are left alone like GIFs. */
export function isAnimatedImage(original: ArrayBuffer) {
  const bytes = new Uint8Array(original);
  const tag = (start: number) => String.fromCharCode(...bytes.subarray(start, start + 4));
  if (tag(0) === 'RIFF' && tag(8) === 'WEBP') return firstChunk(bytes, ['ANIM'], 4096) === 'ANIM';
  if (bytes[0] === 0x89 && tag(0).slice(1) === 'PNG') return firstChunk(bytes, ['acTL', 'IDAT']) === 'acTL';
  return false;
}

/** Re-encodes an image as WebP at its own size; WebP keeps transparency and comes out smaller than JPEG. */
export async function compressImageBytes(original: ArrayBuffer): Promise<Uint8Array | null> {
  const bitmap = await createImageBitmap(new Blob([original]));
  try {
    const { height, width } = bitmap;
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await canvas.convertToBlob({ quality: IMAGE_COMPRESS_QUALITY, type: 'image/webp' });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    bitmap.close();
  }
}

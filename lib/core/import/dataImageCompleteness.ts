/**
 * Whether image bytes reach their format's end marker. A signature alone also matches a cut image,
 * which must stay as text until it is rejoined or retired.
 */
export function isCompleteImage(bytes: Uint8Array, mimeType: string) {
  if (mimeType === 'image/png') return isCompletePng(bytes);
  if (mimeType === 'image/jpeg') return isCompleteJpeg(bytes);
  if (mimeType === 'image/gif') return isCompleteGif(bytes);
  if (mimeType === 'image/webp') return isCompleteWebp(bytes);
  if (mimeType === 'image/avif') return isCompleteAvif(bytes);
  if (mimeType === 'image/bmp') return isCompleteBmp(bytes);
  return false;
}

const at = (bytes: Uint8Array, offset: number) => bytes[offset] ?? 0;

function isCompletePng(bytes: Uint8Array) {
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = at(bytes, offset) * 0x1000000 + (at(bytes, offset + 1) << 16) +
      (at(bytes, offset + 2) << 8) + at(bytes, offset + 3);
    const end = offset + 12 + length;
    if (end > bytes.length) return false;
    if (String.fromCharCode(...bytes.subarray(offset + 4, offset + 8)) === 'IEND') return true;
    offset = end;
  }
  return false;
}

/** Walks the header segments first, so the end marker of an embedded thumbnail does not count. */
function isCompleteJpeg(bytes: Uint8Array) {
  let offset = 2;
  while (offset + 4 <= bytes.length && at(bytes, offset) === 0xff) {
    const marker = at(bytes, offset + 1);
    if (marker === 0xff) { offset += 1; continue; }
    const next = offset + 2 + (at(bytes, offset + 2) << 8) + at(bytes, offset + 3);
    if (marker === 0xda) {
      for (let index = next; index + 1 < bytes.length; index += 1) {
        if (bytes[index] === 0xff && bytes[index + 1] === 0xd9) return true;
      }
      return false;
    }
    offset = next;
  }
  return false;
}

function skipGifSubBlocks(bytes: Uint8Array, offset: number) {
  while (offset < bytes.length && at(bytes, offset) !== 0) offset += at(bytes, offset) + 1;
  return offset + 1;
}

const gifColorTableBytes = (packed: number) => packed & 0x80 ? 3 * 2 ** ((packed & 0x07) + 1) : 0;

function isCompleteGif(bytes: Uint8Array) {
  let offset = 13 + gifColorTableBytes(at(bytes, 10));
  while (offset < bytes.length) {
    const block = at(bytes, offset);
    if (block === 0x3b) return true;
    if (block === 0x21) offset = skipGifSubBlocks(bytes, offset + 2);
    else if (block === 0x2c) offset = skipGifSubBlocks(bytes, offset + 11 + gifColorTableBytes(at(bytes, offset + 9)));
    else return false;
  }
  return false;
}

function isCompleteWebp(bytes: Uint8Array) {
  if (bytes.length < 12) return false;
  const declared = at(bytes, 4) + (at(bytes, 5) << 8) + (at(bytes, 6) << 16) + at(bytes, 7) * 0x1000000;
  return declared + 8 <= bytes.length;
}

function readUint32Be(bytes: Uint8Array, offset: number) {
  return at(bytes, offset) * 0x1000000 + ((at(bytes, offset + 1) << 16) | (at(bytes, offset + 2) << 8) | at(bytes, offset + 3));
}

function readUint32Le(bytes: Uint8Array, offset: number) {
  return at(bytes, offset) + (at(bytes, offset + 1) << 8) + (at(bytes, offset + 2) << 16) + at(bytes, offset + 3) * 0x1000000;
}

function isCompleteAvif(bytes: Uint8Array) {
  let offset = 0;
  let hasFtyp = false;
  let hasPayload = false;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) return false;
    const rawSize = readUint32Be(bytes, offset);
    const type = String.fromCharCode(at(bytes, offset + 4), at(bytes, offset + 5), at(bytes, offset + 6), at(bytes, offset + 7));
    let boxSize = rawSize;
    if (rawSize === 1) {
      if (offset + 16 > bytes.length) return false;
      boxSize = readUint32Be(bytes, offset + 8) * 0x100000000 + readUint32Be(bytes, offset + 12);
      if (boxSize < 16) return false;
    } else if (rawSize < 8) {
      return false;
    }
    if (offset + boxSize > bytes.length) return false;
    if (type === 'ftyp') hasFtyp = true;
    if (type === 'meta' || type === 'mdat') hasPayload = true;
    offset += boxSize;
  }
  return offset === bytes.length && hasFtyp && hasPayload;
}

function isCompleteBmp(bytes: Uint8Array) {
  if (bytes.length < 26 || at(bytes, 0) !== 0x42 || at(bytes, 1) !== 0x4d) return false;
  const declared = readUint32Le(bytes, 2);
  const pixelOffset = readUint32Le(bytes, 10);
  const dibSize = readUint32Le(bytes, 14);
  return pixelOffset >= 14 + dibSize && declared >= pixelOffset && bytes.length >= declared;
}

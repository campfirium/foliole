export interface BinaryImageDimensions {
  height: number;
  width: number;
}

const BMP_DIB_HEADER_SIZES = new Set([12, 40, 52, 56, 64, 108, 124]);

function readUint16Le(bytes: Uint8Array, offset: number) {
  return bytes[offset]! + (bytes[offset + 1]! << 8);
}

function readUint32Le(bytes: Uint8Array, offset: number) {
  return (
    bytes[offset]! +
    (bytes[offset + 1]! << 8) +
    (bytes[offset + 2]! << 16) +
    bytes[offset + 3]! * 0x1000000
  );
}

function readInt32Le(bytes: Uint8Array, offset: number) {
  return (
    bytes[offset]! |
    (bytes[offset + 1]! << 8) |
    (bytes[offset + 2]! << 16) |
    (bytes[offset + 3]! << 24)
  );
}

function readUint32Be(bytes: Uint8Array, offset: number) {
  return (
    bytes[offset]! * 0x1000000 +
    ((bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!)
  );
}

function readFourCC(bytes: Uint8Array, offset: number) {
  return String.fromCharCode(bytes[offset]!, bytes[offset + 1]!, bytes[offset + 2]!, bytes[offset + 3]!);
}

interface IsoBmffBox {
  contentStart: number;
  end: number;
  type: string;
}

function readBox(bytes: Uint8Array, offset: number, limit: number): IsoBmffBox | null {
  if (offset + 8 > limit) return null;
  const rawSize = readUint32Be(bytes, offset);
  const type = readFourCC(bytes, offset + 4);
  if (rawSize === 0) return { contentStart: offset + 8, end: limit, type };
  if (rawSize === 1) {
    if (offset + 16 > limit) return null;
    const extended = readUint32Be(bytes, offset + 8) * 0x100000000 + readUint32Be(bytes, offset + 12);
    if (extended < 16) return null;
    return { contentStart: offset + 16, end: Math.min(limit, offset + extended), type };
  }
  if (rawSize < 8) return null;
  return { contentStart: offset + 8, end: Math.min(limit, offset + rawSize), type };
}

function readIpcoLargestIspe(bytes: Uint8Array, start: number, limit: number): BinaryImageDimensions | null {
  let best: BinaryImageDimensions | null = null;
  for (let offset = start; offset + 8 <= limit;) {
    const box = readBox(bytes, offset, limit);
    if (!box) break;
    if (box.type === 'ispe' && box.contentStart + 12 <= box.end) {
      const width = readUint32Be(bytes, box.contentStart + 4);
      const height = readUint32Be(bytes, box.contentStart + 8);
      if (width > 0 && height > 0 && (!best || width * height > best.width * best.height)) {
        best = { height, width };
      }
    }
    offset = box.end;
  }
  return best;
}

function findChildBox(bytes: Uint8Array, start: number, limit: number, targetType: string): IsoBmffBox | null {
  for (let offset = start; offset + 8 <= limit;) {
    const box = readBox(bytes, offset, limit);
    if (!box) return null;
    if (box.type === targetType) return box;
    offset = box.end;
  }
  return null;
}

export function readAvifDimensions(bytes: Uint8Array): BinaryImageDimensions | null {
  if (bytes.length < 16 || readFourCC(bytes, 4) !== 'ftyp') return null;
  const meta = findChildBox(bytes, 0, bytes.length, 'meta');
  if (!meta || meta.contentStart + 4 > meta.end) return null;
  const iprp = findChildBox(bytes, meta.contentStart + 4, meta.end, 'iprp');
  if (!iprp) return null;
  const ipco = findChildBox(bytes, iprp.contentStart, iprp.end, 'ipco');
  if (!ipco) return null;
  return readIpcoLargestIspe(bytes, ipco.contentStart, ipco.end);
}

export function readBmpDimensions(bytes: Uint8Array): BinaryImageDimensions | null {
  if (bytes.length < 26 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) return null;
  const pixelOffset = readUint32Le(bytes, 10);
  const dibSize = readUint32Le(bytes, 14);
  if (!BMP_DIB_HEADER_SIZES.has(dibSize) || pixelOffset < 14 + dibSize) return null;
  if (dibSize === 12) {
    const width = readUint16Le(bytes, 18);
    const height = readUint16Le(bytes, 20);
    return width > 0 && height > 0 ? { height, width } : null;
  }
  const width = readInt32Le(bytes, 18);
  const height = Math.abs(readInt32Le(bytes, 22));
  return width > 0 && height > 0 ? { height, width } : null;
}

import { isCleanSvgBytes } from './svgSanitizer.js';

export type AttachmentByteKind =
  | 'application/epub+zip'
  | 'application/pdf'
  | 'image/avif'
  | 'image/bmp'
  | 'image/gif'
  | 'image/jpeg'
  | 'image/png'
  | 'image/svg+xml'
  | 'image/webp'
  | 'approved_html'
  | 'unknown';

const XHTML_TRANSITIONAL = '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN"';
const HTML5 = '<!DOCTYPE html>';
const AVIF_BRANDS = new Set(['avif', 'avis']);
const BMP_DIB_HEADER_SIZES = new Set([12, 40, 52, 56, 64, 108, 124]);

function startsWith(bytes: Uint8Array, signature: readonly number[]) {
  return signature.every((value, index) => bytes[index] === value);
}

function asciiPrefix(bytes: Uint8Array, length = 128) {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, length));
}

function fourCC(bytes: Uint8Array, offset: number) {
  if (offset + 4 > bytes.length) return '';
  return String.fromCharCode(bytes[offset]!, bytes[offset + 1]!, bytes[offset + 2]!, bytes[offset + 3]!);
}

function readUint32Be(bytes: Uint8Array, offset: number) {
  return bytes[offset]! * 0x1000000 + ((bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!);
}

function readUint32Le(bytes: Uint8Array, offset: number) {
  return bytes[offset]! + (bytes[offset + 1]! << 8) + (bytes[offset + 2]! << 16) + bytes[offset + 3]! * 0x1000000;
}

function isAvifBytes(bytes: Uint8Array) {
  if (bytes.length < 16 || fourCC(bytes, 4) !== 'ftyp') return false;
  const boxSize = readUint32Be(bytes, 0);
  if (boxSize < 16 || boxSize % 4 !== 0) return false;
  if (AVIF_BRANDS.has(fourCC(bytes, 8))) return true;
  const limit = Math.min(bytes.length, boxSize);
  for (let offset = 16; offset + 4 <= limit; offset += 4) {
    if (AVIF_BRANDS.has(fourCC(bytes, offset))) return true;
  }
  return false;
}

function isBmpBytes(bytes: Uint8Array) {
  if (bytes.length < 26 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) return false;
  const pixelOffset = readUint32Le(bytes, 10);
  const dibSize = readUint32Le(bytes, 14);
  return BMP_DIB_HEADER_SIZES.has(dibSize) && pixelOffset >= 14 + dibSize;
}

export function classifyAttachmentBytes(bytes: Uint8Array): AttachmentByteKind {
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return 'application/epub+zip';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  const ascii = asciiPrefix(bytes);
  if (ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a')) return 'image/gif';
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
      startsWith(bytes.subarray(8), [0x57, 0x45, 0x42, 0x50])) return 'image/webp';
  if (isAvifBytes(bytes)) return 'image/avif';
  if (isBmpBytes(bytes)) return 'image/bmp';
  if (isCleanSvgBytes(bytes)) return 'image/svg+xml';
  if (ascii.startsWith('%PDF-')) return 'application/pdf';
  if (ascii.startsWith(XHTML_TRANSITIONAL) || ascii.startsWith(HTML5)) return 'approved_html';
  return 'unknown';
}

export function isSupportedAttachmentKind(kind: AttachmentByteKind) {
  return kind !== 'approved_html' && kind !== 'unknown';
}

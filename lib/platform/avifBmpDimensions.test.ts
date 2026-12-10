import { describe, expect, it } from 'vitest';

import { isCompleteImage } from '../core/import/dataImageCompleteness.js';

import { readAvifDimensions, readBmpDimensions } from './avifBmpDimensions.js';
import { isSafeMarkdownDataImageUrl, parseMarkdownDataImageSize } from './markdownImageDataUrl.js';

function box(type: string, payload: Uint8Array) {
  const result = new Uint8Array(8 + payload.length);
  const view = new DataView(result.buffer);
  view.setUint32(0, result.length);
  for (let index = 0; index < 4; index += 1) result[4 + index] = type.charCodeAt(index);
  result.set(payload, 8);
  return result;
}

function concat(...parts: Uint8Array[]) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function buildAvif(width: number, height: number) {
  const ftyp = box('ftyp', new TextEncoder().encode('avif\0\0\0\0mif1miaf'));
  const ispePayload = new Uint8Array(12);
  const ispeView = new DataView(ispePayload.buffer);
  ispeView.setUint32(4, width);
  ispeView.setUint32(8, height);
  const meta = box('meta', concat(new Uint8Array(4), box('iprp', box('ipco', box('ispe', ispePayload)))));
  const mdat = box('mdat', new Uint8Array([1, 2, 3, 4]));
  return concat(ftyp, meta, mdat);
}

function buildBmp(width: number, height: number) {
  const bytes = new Uint8Array(58);
  const view = new DataView(bytes.buffer);
  bytes[0] = 0x42;
  bytes[1] = 0x4d;
  view.setUint32(2, 58, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  return bytes;
}

describe('AVIF and BMP dimensions, data URLs, and completeness', () => {
  it('reads dimensions and completeness for AVIF', () => {
    const avif = buildAvif(640, 480);
    expect(readAvifDimensions(avif)).toEqual({ width: 640, height: 480 });
    expect(isCompleteImage(avif, 'image/avif')).toBe(true);
    expect(isCompleteImage(avif.subarray(0, avif.length - 2), 'image/avif')).toBe(false);
    const dataUrl = `data:image/avif;base64,${Buffer.from(avif).toString('base64')}`;
    expect(isSafeMarkdownDataImageUrl(dataUrl)).toBe(true);
    expect(parseMarkdownDataImageSize(dataUrl)).toEqual({ width: 640, height: 480 });
  });

  it('reads dimensions and completeness for BMP including top-down negative heights', () => {
    const bmp = buildBmp(320, -240);
    expect(readBmpDimensions(bmp)).toEqual({ width: 320, height: 240 });
    expect(isCompleteImage(bmp, 'image/bmp')).toBe(true);
    expect(isCompleteImage(bmp.subarray(0, 40), 'image/bmp')).toBe(false);
    const dataUrl = `data:image/bmp;base64,${Buffer.from(bmp).toString('base64')}`;
    expect(isSafeMarkdownDataImageUrl(dataUrl)).toBe(true);
    expect(parseMarkdownDataImageSize(dataUrl)).toEqual({ width: 320, height: 240 });
  });

  it('reads dimensions and completeness for real ffmpeg-encoded AVIF and BMP payloads', () => {
    const realAvif = Buffer.from(
      'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAAAlAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAABAAAAAQAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAATY29scm5jbHgAAgACAAIAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAAtbWRhdAoLAgAABVV//Gr5gEAyFhAAugIIIEEBAAAIAJXPS36DnqdTZEA=',
      'base64'
    );
    const realBmp = Buffer.from(
      'Qk3GAAAAAAAAADYAAAAoAAAACAAAAAYAAAABABgAAAAAAJAAAAAAAAAAAAAAAAAAAAAAAAAAAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8AAH8A',
      'base64'
    );
    expect(readAvifDimensions(realAvif)).toEqual({ width: 64, height: 64 });
    expect(isCompleteImage(realAvif, 'image/avif')).toBe(true);
    expect(readBmpDimensions(realBmp)).toEqual({ width: 8, height: 6 });
    expect(isCompleteImage(realBmp, 'image/bmp')).toBe(true);
  });
});

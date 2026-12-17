import { describe, expect, it } from 'vitest';

import { classifyAttachmentBytes } from './attachmentByteClassification.js';
import { buildCanonicalAttachmentKey } from './canonicalAttachmentKey.js';
import fixture from './fixtures/canonical-attachment-preflight-corpus.json' with { type: 'json' };

describe('canonical attachment preflight corpus', () => {
  it.each(fixture)('positively classifies $name', (entry) => {
    const bytes = 'prefixHex' in entry
      ? Buffer.from(entry.prefixHex as string, 'hex')
      : Buffer.from(entry.prefixText as string, 'utf8');
    expect(classifyAttachmentBytes(bytes)).toBe(entry.expectedKind);
  });

  it('uses one stable canonical key mapping for every host fixture', () => {
    const hash = 'a'.repeat(64);
    const cases: Array<[string, string]> = [
      ['application/epub+zip', `${hash}.epub`],
      ['image/avif', `${hash}.avif`], ['image/bmp', `${hash}.bmp`],
      ['image/png', `${hash}.png`], ['image/jpeg', `${hash}.jpg`], ['image/gif', `${hash}.gif`],
      ['image/webp', `${hash}.webp`], ['application/pdf', `${hash}.pdf`], ['image/svg+xml', `${hash}.svg`]
    ];
    expect(cases.map(([mime, expected]) => buildCanonicalAttachmentKey(hash, mime) === expected))
      .toEqual([true, true, true, true, true, true, true, true, true]);
    expect(buildCanonicalAttachmentKey(hash, 'text/html')).toBeNull();
  });

  it('classifies WebP when the RIFF size contains non-UTF8 bytes', () => {
    expect(classifyAttachmentBytes(Buffer.from('52494646e0b000005745425056503820', 'hex'))).toBe('image/webp');
  });

  it('classifies AVIF by major or compatible brand while rejecting HEIC and MP4', () => {
    const mif1Avif = Buffer.concat([
      Buffer.from([0, 0, 0, 28]), Buffer.from('ftypmif1'), Buffer.from([0, 0, 0, 0]), Buffer.from('miaf'), Buffer.from('avif'), Buffer.from('MA1B')
    ]);
    const avis = Buffer.concat([Buffer.from([0, 0, 0, 16]), Buffer.from('ftypavis'), Buffer.from([0, 0, 0, 0])]);
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypheic'), Buffer.from([0, 0, 0, 0]), Buffer.from('mif1')]);
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypisom'), Buffer.from([0, 0, 0, 0]), Buffer.from('mp41')]);
    expect(classifyAttachmentBytes(mif1Avif)).toBe('image/avif');
    expect(classifyAttachmentBytes(avis)).toBe('image/avif');
    expect(classifyAttachmentBytes(heic)).toBe('unknown');
    expect(classifyAttachmentBytes(mp4)).toBe('unknown');
  });

  it('classifies valid BMP headers while rejecting plain text starting with BM', () => {
    const bmp = Buffer.alloc(58);
    bmp.write('BM', 0, 'ascii');
    bmp.writeUInt32LE(58, 2);
    bmp.writeUInt32LE(54, 10);
    bmp.writeUInt32LE(40, 14);
    expect(classifyAttachmentBytes(bmp)).toBe('image/bmp');
    expect(classifyAttachmentBytes(Buffer.from('BM plain text document that happens to be long enough'))).toBe('unknown');
  });
});

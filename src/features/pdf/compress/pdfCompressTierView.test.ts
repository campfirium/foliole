import { describe, expect, it } from 'vitest';

import type { PdfCompressMode, PdfCompressStats } from './pdfCompressEngine';
import {
  compressedWithoutOption,
  formatTierFooterSummary,
  noShrinkReasonKey,
  pickPreferredCompressMode,
  tierButtonValue,
  tierUnavailable
} from './pdfCompressTierView';
import type { PdfCompressTierResult, PdfCompressTierState } from './usePdfCompressSession';

function makeOutcome(
  bytesLength: number,
  overrides?: Omit<Partial<PdfCompressTierResult>, 'stats'> & { stats?: Partial<PdfCompressStats> }
): PdfCompressTierResult {
  return {
    bytes: new Uint8Array(bytesLength),
    sizeBytes: bytesLength,
    hadInvisibleText: false,
    hasText: true,
    imagePages: [1],
    imagesChanged: 0,
    pageCount: 1,
    ...overrides,
    stats: {
      alreadyBelowTargetCount: 0,
      colorGrayBytes: 0,
      imageCount: 1,
      keptOriginalCount: 0,
      monochromeBytes: 0,
      monochromeCount: 0,
      textPageCount: 1,
      ...overrides?.stats
    }
  };
}

const t = ((key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)) as Parameters<typeof formatTierFooterSummary>[0];

describe('pdfCompressTierView', () => {
  it('picks smaller first when it shrinks, otherwise falls through to textOnly', () => {
    const tiers: Record<PdfCompressMode, PdfCompressTierState> = {
      smaller: { outcome: makeOutcome(500), status: 'ready' },
      textOnly: { outcome: makeOutcome(100), status: 'ready' }
    };
    expect(pickPreferredCompressMode(tiers, 1000)).toBe('smaller');

    tiers.smaller = { outcome: makeOutcome(1000), status: 'ready' };
    expect(pickPreferredCompressMode(tiers, 1000)).toBe('textOnly');
  });

  it('allows any real saving and notes the Downloads copy only when none exists yet', () => {
    const smallerTier: PdfCompressTierState = { outcome: makeOutcome(950), status: 'ready' };
    expect(tierUnavailable(smallerTier, 'smaller', 1000)).toBe(false);
    expect(formatTierFooterSummary(t, smallerTier, 'smaller', { has_original_backup: false, size_bytes: 1000 }))
      .toEqual({ applicable: true, text: 'desktop.pdf.compress.originalNote' });
    expect(formatTierFooterSummary(t, smallerTier, 'smaller', { has_original_backup: true, size_bytes: 1000 }))
      .toEqual({ applicable: true, text: 'desktop.pdf.compress.originalKeptNote' });
  });

  it('refuses to compress images of an already compressed topic again', () => {
    const compressed: PdfCompressTierState = { status: 'compressed' };
    expect(tierUnavailable(compressed, 'smaller', 1000)).toBe(true);
    expect(tierButtonValue(t, compressed, 'smaller', 1000)).toBe('desktop.pdf.compress.alreadyCompressed');
    expect(formatTierFooterSummary(t, compressed, 'smaller', { has_original_backup: true, size_bytes: 1000 }))
      .toEqual({ applicable: false, text: null });
    const noText = { outcome: { ...makeOutcome(1000), bytes: null }, status: 'ready' } as PdfCompressTierState;
    expect(compressedWithoutOption({ smaller: compressed, textOnly: noText }, { has_original_backup: true, size_bytes: 1000 })).toBe(true);
    expect(compressedWithoutOption({ smaller: compressed, textOnly: { status: 'computing' } }, { has_original_backup: true, size_bytes: 1000 })).toBe(false);
    expect(compressedWithoutOption({ smaller: noText, textOnly: noText }, { has_original_backup: false, size_bytes: 1000 })).toBe(false);
    expect(pickPreferredCompressMode({ smaller: compressed, textOnly: { outcome: makeOutcome(100), status: 'ready' } }, 1000))
      .toBe('textOnly');
  });

  it('reports factual no-shrink reasons from engine stats', () => {
    expect(noShrinkReasonKey(makeOutcome(1000, { blockedReason: 'signed' }), 'smaller')).toBe('desktop.pdf.compress.reason.signed');
    expect(noShrinkReasonKey(makeOutcome(1000, { stats: { imageCount: 0 } }), 'smaller')).toBe('desktop.pdf.compress.reason.noImages');
    expect(noShrinkReasonKey(makeOutcome(1000, { stats: { monochromeBytes: 900, monochromeCount: 3 } }), 'smaller'))
      .toBe('desktop.pdf.compress.reason.monochrome');
    expect(noShrinkReasonKey(makeOutcome(1000, { stats: { keptOriginalCount: 2 } }), 'smaller'))
      .toBe('desktop.pdf.compress.reason.alreadyOptimized');
    expect(noShrinkReasonKey(makeOutcome(1000, { stats: { alreadyBelowTargetCount: 2 } }), 'smaller'))
      .toBe('desktop.pdf.compress.reason.lowResolution');
  });
});

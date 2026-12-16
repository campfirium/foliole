import type { useLocalization } from '../../../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../../../shared/localization/translations';

import { PDF_COMPRESS_MODES, type PdfCompressMode } from './pdfCompressEngine';
import { formatPdfCompressSize } from './pdfCompressSize';
import type { PdfCompressTierResult, PdfCompressTierState } from './usePdfCompressSession';

type Translate = ReturnType<typeof useLocalization>['t'];

type TierOutcome = Omit<PdfCompressTierResult, 'bytes'>;

export function outcomeUsable(outcome: TierOutcome, mode: PdfCompressMode, originalBytes: number) {
  if (outcome.blockedReason) return false;
  if (mode === 'textOnly' && !outcome.hasText) return false;
  return outcome.sizeBytes < originalBytes;
}

export function tierUnavailable(tier: PdfCompressTierState, mode: PdfCompressMode, originalBytes: number) {
  if (tier.status === 'failed' || tier.status === 'compressed') return true;
  if (tier.status !== 'ready') return false;
  return !outcomeUsable(tier.outcome, mode, originalBytes);
}

export function pickPreferredCompressMode(
  tiers: Record<PdfCompressMode, PdfCompressTierState>,
  originalBytes: number
): PdfCompressMode | null {
  for (const mode of PDF_COMPRESS_MODES) {
    const tier = tiers[mode];
    if (tier.status === 'ready' && !tierUnavailable(tier, mode, originalBytes)) return mode;
  }
  return null;
}

/** A compressed topic where no tier would change anything: the panel shows the PDF as unchanged. */
export function compressedWithoutOption(
  tiers: Record<PdfCompressMode, PdfCompressTierState>,
  source: { has_original_backup: boolean; size_bytes: number }
) {
  return source.has_original_backup
    && PDF_COMPRESS_MODES.every((mode) => tiers[mode].status !== 'computing' && tierUnavailable(tiers[mode], mode, source.size_bytes));
}

export function noShrinkReasonKey(outcome: TierOutcome, mode: PdfCompressMode): TranslationKey {
  if (outcome.blockedReason === 'encrypted') return 'desktop.pdf.compress.reason.encrypted';
  if (outcome.blockedReason === 'signed') return 'desktop.pdf.compress.reason.signed';
  if (mode === 'textOnly' && !outcome.hasText) return 'desktop.pdf.compress.noTextLayer';
  const { stats } = outcome;
  if (stats.imageCount === 0) return 'desktop.pdf.compress.reason.noImages';
  if (stats.monochromeCount > 0 && stats.monochromeBytes >= stats.colorGrayBytes) {
    return 'desktop.pdf.compress.reason.monochrome';
  }
  if (mode === 'smaller' && stats.keptOriginalCount > 0 && outcome.imagesChanged === 0) {
    return 'desktop.pdf.compress.reason.alreadyOptimized';
  }
  if (mode === 'smaller' && stats.alreadyBelowTargetCount > 0 && outcome.imagesChanged === 0) {
    return 'desktop.pdf.compress.reason.lowResolution';
  }
  return 'desktop.pdf.compress.cannotShrink';
}

export function tierButtonValue(
  t: Translate,
  tier: PdfCompressTierState,
  mode: PdfCompressMode,
  originalBytes: number
) {
  if (tier.status === 'computing') return t('desktop.pdf.compress.computing');
  if (tier.status === 'compressed') return t('desktop.pdf.compress.alreadyCompressed');
  if (tier.status === 'failed') return t('desktop.pdf.compress.tierFailed');
  if (tier.outcome.blockedReason) return t('desktop.pdf.compress.cannotShrink');
  if (mode === 'textOnly' && !tier.outcome.hasText) return t('desktop.pdf.compress.noTextLayer');
  if (tier.outcome.sizeBytes >= originalBytes) return t('desktop.pdf.compress.cannotShrink');
  return formatPdfCompressSize(tier.outcome.sizeBytes);
}

export function formatTierFooterSummary(
  t: Translate,
  tier: PdfCompressTierState,
  mode: PdfCompressMode,
  source: { has_original_backup: boolean; size_bytes: number }
) {
  if (tier.status === 'computing') return { applicable: false, text: t('desktop.pdf.compress.summaryComputing') };
  if (tier.status === 'compressed') return { applicable: false, text: null };
  if (tier.status === 'failed') return { applicable: false, text: t('desktop.pdf.compress.tierFailed') };
  if (tierUnavailable(tier, mode, source.size_bytes)) {
    return { applicable: false, text: t(noShrinkReasonKey(tier.outcome, mode)) };
  }
  // A compressed topic already has its true original in Downloads; nothing new is saved there.
  return {
    applicable: true,
    text: t(source.has_original_backup ? 'desktop.pdf.compress.originalKeptNote' : 'desktop.pdf.compress.originalNote')
  };
}

import type { useLocalization } from '../../../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../../../shared/localization/translations';

import { PDF_COMPRESS_MODES, type PdfCompressMode } from './pdfCompressEngine';
import { formatPdfCompressSize, pdfCompressSaving } from './pdfCompressSize';
import type { PdfCompressTierResult, PdfCompressTierState } from './usePdfCompressSession';

type Translate = ReturnType<typeof useLocalization>['t'];

type TierOutcome = Omit<PdfCompressTierResult, 'bytes'>;

export function outcomeUsable(outcome: TierOutcome, mode: PdfCompressMode, originalBytes: number) {
  if (outcome.blockedReason) return false;
  if (mode === 'textOnly' && !outcome.hasText) return false;
  return outcome.sizeBytes < originalBytes;
}

export function tierUnavailable(tier: PdfCompressTierState, mode: PdfCompressMode, originalBytes: number) {
  if (tier.status === 'failed') return true;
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
  if (tier.status === 'failed') return t('desktop.pdf.compress.tierFailed');
  if (tier.outcome.blockedReason) return t('desktop.pdf.compress.cannotShrink');
  if (mode === 'textOnly' && !tier.outcome.hasText) return t('desktop.pdf.compress.noTextLayer');
  if (tier.outcome.sizeBytes >= originalBytes) return t('desktop.pdf.compress.cannotShrink');
  return formatPdfCompressSize(tier.outcome.sizeBytes);
}

export function tierHeaderHint(
  t: Translate,
  tier: PdfCompressTierState,
  mode: PdfCompressMode,
  originalBytes: number
) {
  if (tier.status === 'ready' && tierUnavailable(tier, mode, originalBytes)) {
    return t(noShrinkReasonKey(tier.outcome, mode));
  }
  if (mode === 'textOnly' && tier.status === 'ready' && tier.outcome.hadInvisibleText) {
    return t('desktop.pdf.compress.hint.textOnlyScanned');
  }
  return t(`desktop.pdf.compress.hint.${mode}`);
}

export function formatTierFooterSummary(
  t: Translate,
  tier: PdfCompressTierState,
  mode: PdfCompressMode,
  source: { highlight_count: number; size_bytes: number }
) {
  if (tier.status === 'computing') return { applicable: false, text: t('desktop.pdf.compress.summaryComputing') };
  if (tier.status === 'failed') return { applicable: false, text: t('desktop.pdf.compress.tierFailed') };
  if (tierUnavailable(tier, mode, source.size_bytes)) {
    return { applicable: false, text: t(noShrinkReasonKey(tier.outcome, mode)) };
  }
  const saving = pdfCompressSaving(source.size_bytes, tier.outcome.sizeBytes);
  const key: TranslationKey = mode === 'smaller' && saving.modest
    ? (source.highlight_count > 0 ? 'desktop.pdf.compress.summaryModest' : 'desktop.pdf.compress.summaryModestNoHighlights')
    : (source.highlight_count > 0 ? 'desktop.pdf.compress.summary' : 'desktop.pdf.compress.summaryNoHighlights');
  return {
    applicable: true,
    text: t(key, {
      count: source.highlight_count,
      percent: saving.percent,
      saved: formatPdfCompressSize(saving.saved)
    })
  };
}

import { useEffect, useState } from 'react';

import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import {
  applyNodePdfCompression,
  revealPdfCompressionOriginal,
  revertNodePdfCompression
} from '../../../shared/platform/desktop/pdfCompressActions';
import {
  AppButton,
  AppDialog,
  AppDialogActions,
  AppDialogBody,
  AppDialogContent,
  AppDialogOverlay,
  AppDialogPortal,
  AppDialogTitle
} from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';
import { ReviewOverlayActionButton, ReviewOverlayDivider } from '../../../shared/ui/ReviewOverlayActionButton';

import { PDF_COMPRESS_MODES, type PdfCompressMode } from './pdfCompressEngine';
import { PdfCompressPages } from './PdfCompressPages';
import { formatPdfCompressSize, pdfCompressSaving } from './pdfCompressSize';
import { usePdfCompressSession, type PdfCompressSession, type PdfCompressTierState } from './usePdfCompressSession';

type ReadySession = Extract<PdfCompressSession, { status: 'ready' }>;
type Translate = ReturnType<typeof useLocalization>['t'];

const ZOOM_STEPS = [1, 1.5, 2, 2.5, 3];

function tierUnavailable(tier: PdfCompressTierState, mode: PdfCompressMode) {
  return tier.status === 'failed' || (mode === 'textOnly' && tier.status === 'ready' && !tier.outcome.hasText);
}

function tierValue(t: Translate, tier: PdfCompressTierState, mode: PdfCompressMode) {
  if (tier.status === 'computing') return t('desktop.pdf.compress.computing');
  if (tier.status === 'failed') return t('desktop.pdf.compress.tierFailed');
  if (mode === 'textOnly' && !tier.outcome.hasText) return t('desktop.pdf.compress.noTextLayer');
  return formatPdfCompressSize(tier.outcome.bytes.length);
}

function tierHint(t: Translate, tier: PdfCompressTierState, mode: PdfCompressMode) {
  if (mode === 'textOnly' && tier.status === 'ready' && tier.outcome.hadInvisibleText) {
    return t('desktop.pdf.compress.hint.textOnlyScanned');
  }
  return t(`desktop.pdf.compress.hint.${mode}`);
}

function TierHeader(props: {
  mode: PdfCompressMode;
  onModeChange: (mode: PdfCompressMode) => void;
  onZoomChange: (zoom: number) => void;
  session: ReadySession;
  zoom: number;
}) {
  const { t } = useLocalization();
  const zoomIndex = ZOOM_STEPS.indexOf(props.zoom);
  return (
    <header className="flex min-h-10 flex-none items-center gap-3 border-b border-foreground/[0.06] px-3 pl-4">
      <div aria-label={t('desktop.pdf.compress.tierSelector')} className="flex flex-none items-center gap-1" role="group">
        {PDF_COMPRESS_MODES.map((mode) => {
          const tier = props.session.tiers[mode];
          return (
            <AppButton
              active={props.mode === mode}
              className="data-[active=true]:bg-[var(--app-control-bg-hover-color)] data-[active=true]:text-foreground"
              disabled={tierUnavailable(tier, mode)}
              key={mode}
              onClick={() => props.onModeChange(mode)}
              variant="ghost"
            >
              <span>{t(`desktop.pdf.compress.tier.${mode}`)}</span>
              <span className="ml-1.5 text-foreground/40">{tierValue(t, tier, mode)}</span>
            </AppButton>
          );
        })}
      </div>
      <span className="min-w-0 flex-1 truncate text-ui-xs text-foreground/40">
        {tierHint(t, props.session.tiers[props.mode], props.mode)}
      </span>
      <div className="flex flex-none items-center gap-1 text-ui-xs text-foreground/55">
        <AppButton aria-label={t('desktop.pdf.compress.zoomOut')} disabled={zoomIndex <= 0}
          onClick={() => props.onZoomChange(ZOOM_STEPS[zoomIndex - 1] ?? 1)} variant="ghost">−</AppButton>
        <span className="w-10 text-center tabular-nums">{Math.round(props.zoom * 100)}%</span>
        <AppButton aria-label={t('desktop.pdf.compress.zoomIn')} disabled={zoomIndex >= ZOOM_STEPS.length - 1}
          onClick={() => props.onZoomChange(ZOOM_STEPS[zoomIndex + 1] ?? props.zoom)} variant="ghost">+</AppButton>
      </div>
    </header>
  );
}

function originalFolderFor(locale: string) {
  return locale.toLowerCase().startsWith('zh') ? 'zh' as const : 'en' as const;
}

function footerSummary(t: Translate, session: ReadySession, mode: PdfCompressMode) {
  const tier = session.tiers[mode];
  if (tier.status === 'computing') return { applicable: false, text: t('desktop.pdf.compress.summaryComputing') };
  if (tierUnavailable(tier, mode)) return { applicable: false, text: tierValue(t, tier, mode) };
  if (tier.status !== 'ready') return { applicable: false, text: '' };
  const saving = pdfCompressSaving(session.source.size_bytes, tier.outcome.bytes.length);
  if (!saving.worthApplying) return { applicable: false, text: t('desktop.pdf.compress.barelyShrinks') };
  return {
    applicable: true,
    text: t(session.source.highlight_count > 0 ? 'desktop.pdf.compress.summary' : 'desktop.pdf.compress.summaryNoHighlights', {
      count: session.source.highlight_count,
      percent: saving.percent,
      saved: formatPdfCompressSize(saving.saved)
    })
  };
}

async function undoCompression(t: Translate, nodeId: string, applied: { original_path: string; previous_storage_key: string; storage_key: string }) {
  const result = await revertNodePdfCompression({
    compressedStorageKey: applied.storage_key,
    nodeId,
    originalPath: applied.original_path,
    originalStorageKey: applied.previous_storage_key
  }).catch(() => null);
  showAppRuntimeNotice(
    t(result?.status === 'reverted' ? 'desktop.pdf.compress.undone' : 'desktop.pdf.compress.undoFailed'),
    result?.status === 'reverted' ? 'success' : 'error'
  );
}

function useApplyCompression(nodeId: string, session: PdfCompressSession, mode: PdfCompressMode, onDone: () => void) {
  const { locale, t } = useLocalization();
  const [applying, setApplying] = useState(false);
  const apply = async () => {
    const tier = session.status === 'ready' ? session.tiers[mode] : null;
    if (session.status !== 'ready' || tier?.status !== 'ready' || applying) return;
    setApplying(true);
    const result = await applyNodePdfCompression({
      bytes: tier.outcome.bytes,
      expectedStorageKey: session.source.storage_key,
      nodeId,
      originalFolder: originalFolderFor(locale)
    }).catch(() => null);
    setApplying(false);
    if (result?.status !== 'applied') {
      showAppRuntimeNotice(t('desktop.pdf.compress.applyFailed'), 'error');
      return;
    }
    onDone();
    showAppRuntimeNotice(
      t('desktop.pdf.compress.applied', { saved: formatPdfCompressSize(result.original_size_bytes - result.compressed_size_bytes) }),
      'success',
      { label: t('desktop.pdf.compress.undo'), onSelect: () => void undoCompression(t, nodeId, result) },
      {
        durationMs: 12000,
        secondaryAction: {
          label: t('desktop.pdf.compress.revealOriginal'),
          onSelect: () => void revealPdfCompressionOriginal(result.original_path)
        }
      }
    );
  };
  return { applying, apply };
}

function PanelBody(props: { mode: PdfCompressMode; onModeChange: (mode: PdfCompressMode) => void; session: PdfCompressSession }) {
  const { t } = useLocalization();
  const [zoom, setZoom] = useState(1);
  if (props.session.status !== 'ready') {
    return (
      <div className="flex flex-1 items-center justify-center text-ui-sm text-foreground/45">
        {t(props.session.status === 'loading' ? 'desktop.pdf.compress.loading' : 'desktop.pdf.compress.loadFailed')}
      </div>
    );
  }
  const tier = props.session.tiers[props.mode];
  const ready = tier.status === 'ready' && !tierUnavailable(tier, props.mode) ? tier.outcome : null;
  const imagePages = PDF_COMPRESS_MODES
    .map((mode) => props.session.status === 'ready' ? props.session.tiers[mode] : null)
    .find((entry) => entry?.status === 'ready');
  return (
    <section className="relative flex h-full min-h-0 w-full flex-col overflow-hidden">
      <TierHeader mode={props.mode} onModeChange={props.onModeChange} onZoomChange={setZoom} session={props.session} zoom={zoom} />
      <PdfCompressPages
        compressed={ready?.bytes ?? null}
        compressedLabel={ready ? formatPdfCompressSize(ready.bytes.length) : t('desktop.pdf.compress.computing')}
        imagePages={imagePages?.status === 'ready' ? imagePages.outcome.imagePages : []}
        original={props.session.original}
        originalLabel={formatPdfCompressSize(props.session.source.size_bytes)}
        zoom={zoom}
      />
    </section>
  );
}

export function PdfCompressPanel(props: { nodeId: string; onClose: () => void }) {
  const { t } = useLocalization();
  const session = usePdfCompressSession(props.nodeId);
  const [mode, setMode] = useState<PdfCompressMode>('dpi100');
  const { applying, apply } = useApplyCompression(props.nodeId, session, mode, props.onClose);

  useEffect(() => {
    if (session.status !== 'ready') return;
    const textOnly = session.tiers.textOnly;
    if (mode === 'textOnly' && tierUnavailable(textOnly, 'textOnly')) setMode('dpi100');
  }, [mode, session]);

  const summary = session.status === 'ready' ? footerSummary(t, session, mode) : { applicable: false, text: '' };
  return (
    <AppDialog onOpenChange={(open) => { if (!open) props.onClose(); }} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent aria-describedby={undefined}
          className="h-[min(900px,calc(100vh-48px))] w-[min(1680px,calc(100vw-48px))]" layout="task">
          <AppDialogTitle>{t('desktop.pdf.compress.title')}</AppDialogTitle>
          <AppDialogBody className="flex min-h-0 flex-1 overflow-hidden !p-0">
            <PanelBody mode={mode} onModeChange={setMode} session={session} />
          </AppDialogBody>
          <AppDialogActions>
            <div className="flex min-h-10 w-full items-center gap-4">
              <span className="min-w-0 flex-1 truncate pl-1 text-ui-xs text-foreground/50">{summary.text}</span>
              <ReviewOverlayActionButton
                className="min-w-32 font-medium text-foreground/86"
                disabled={!summary.applicable}
                label={t('desktop.pdf.compress.apply')}
                loading={applying}
                loadingLabel={t('desktop.pdf.compress.applying')}
                onClick={() => void apply()}
              />
              <ReviewOverlayDivider />
              <ReviewOverlayActionButton className="min-w-24 text-foreground/68" disabled={applying}
                label={t('desktop.pdf.compress.cancel')} onClick={props.onClose} />
            </div>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

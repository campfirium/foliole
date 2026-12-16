import { useEffect, useRef, useState } from 'react';

import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { applyNodePdfCompression } from '../../../shared/platform/desktop/pdfCompressActions';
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
import { formatPdfCompressSize } from './pdfCompressSize';
import {
  formatTierFooterSummary,
  pickPreferredCompressMode,
  tierButtonValue,
  tierUnavailable
} from './pdfCompressTierView';
import { usePdfCompressSession, type PdfCompressSession } from './usePdfCompressSession';

type ReadySession = Extract<PdfCompressSession, { status: 'ready' }>;

const ZOOM_STEPS = [1, 1.5, 2, 2.5, 3];

function TierHeader(props: {
  mode: PdfCompressMode;
  onModeChange: (mode: PdfCompressMode) => void;
  onZoomChange: (zoom: number) => void;
  session: ReadySession;
  zoom: number;
}) {
  const { t } = useLocalization();
  const zoomIndex = ZOOM_STEPS.indexOf(props.zoom);
  const originalBytes = props.session.source.size_bytes;
  return (
    <header className="flex min-h-10 flex-none items-center gap-3 border-b border-foreground/[0.06] px-3 pl-4">
      <div aria-label={t('desktop.pdf.compress.tierSelector')} className="flex flex-none items-center gap-1" role="group">
        {PDF_COMPRESS_MODES.map((mode) => {
          const tier = props.session.tiers[mode];
          return (
            <AppButton
              active={props.mode === mode}
              className="data-[active=true]:bg-[var(--app-control-bg-hover-color)] data-[active=true]:text-foreground"
              disabled={tierUnavailable(tier, mode, originalBytes) && props.mode !== mode}
              key={mode}
              onClick={() => props.onModeChange(mode)}
              variant="ghost"
            >
              <span>{t(`desktop.pdf.compress.tier.${mode}`)}</span>
              <span className="ml-1.5 text-foreground/40">{tierButtonValue(t, tier, mode, originalBytes)}</span>
            </AppButton>
          );
        })}
      </div>
      <span className="flex-1" />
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

function useApplyCompression(nodeId: string, session: PdfCompressSession, mode: PdfCompressMode, onDone: () => void) {
  const { locale, t } = useLocalization();
  const [applying, setApplying] = useState(false);
  const apply = async () => {
    const tier = session.status === 'ready' ? session.tiers[mode] : null;
    if (session.status !== 'ready' || tier?.status !== 'ready' || !tier.outcome.bytes || applying) return;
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
    showAppRuntimeNotice(t('desktop.pdf.compress.applied'), 'success');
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
  const originalBytes = props.session.source.size_bytes;
  const tier = props.session.tiers[props.mode];
  const ready = tier.status === 'ready' && !tierUnavailable(tier, props.mode, originalBytes) ? tier.outcome : null;
  const imagePages = PDF_COMPRESS_MODES
    .map((mode) => props.session.status === 'ready' ? props.session.tiers[mode] : null)
    .find((entry) => entry?.status === 'ready');
  return (
    <section className="relative flex h-full min-h-0 w-full flex-col overflow-hidden">
      <TierHeader mode={props.mode} onModeChange={props.onModeChange} onZoomChange={setZoom} session={props.session} zoom={zoom} />
      <PdfCompressPages
        compressed={ready?.bytes ?? null}
        compressedLabel={ready ? formatPdfCompressSize(ready.sizeBytes) : tierButtonValue(t, tier, props.mode, originalBytes)}
        imagePages={imagePages?.status === 'ready' ? imagePages.outcome.imagePages : []}
        originalUrl={props.session.originalUrl}
        originalLabel={formatPdfCompressSize(originalBytes)}
        zoom={zoom}
      />
    </section>
  );
}

function PanelFooter(props: {
  applying: boolean;
  onApply: () => void;
  onClose: () => void;
  summary: { applicable: boolean; note: string | null; text: string };
}) {
  const { t } = useLocalization();
  return (
    <AppDialogActions>
      <div className="flex min-h-10 w-full items-center gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 pl-1">
          <span className="truncate text-ui-sm text-foreground/80">{props.summary.text}</span>
          {props.summary.note ? <span className="truncate text-ui-xs text-foreground/50">{props.summary.note}</span> : null}
        </div>
        <ReviewOverlayActionButton
          className="min-w-32 font-medium text-foreground/86"
          disabled={!props.summary.applicable}
          label={t('desktop.pdf.compress.apply')}
          loading={props.applying}
          loadingLabel={t('desktop.pdf.compress.applying')}
          onClick={props.onApply}
        />
        <ReviewOverlayDivider />
        <ReviewOverlayActionButton className="min-w-24 text-foreground/68" disabled={props.applying}
          label={t('desktop.pdf.compress.cancel')} onClick={props.onClose} />
      </div>
    </AppDialogActions>
  );
}

export function PdfCompressPanel(props: { nodeId: string; onClose: () => void }) {
  const { t } = useLocalization();
  const session = usePdfCompressSession(props.nodeId);
  const [mode, setMode] = useState<PdfCompressMode>('smaller');
  const userPickedRef = useRef(false);
  const { applying, apply } = useApplyCompression(props.nodeId, session, mode, props.onClose);

  useEffect(() => {
    userPickedRef.current = false;
    setMode('smaller');
  }, [props.nodeId]);

  useEffect(() => {
    if (session.status !== 'ready' || userPickedRef.current) return;
    const preferred = pickPreferredCompressMode(session.tiers, session.source.size_bytes);
    if (preferred && preferred !== mode) setMode(preferred);
  }, [mode, session]);

  const handleModeChange = (next: PdfCompressMode) => {
    userPickedRef.current = true;
    setMode(next);
  };

  const summary = session.status === 'ready'
    ? formatTierFooterSummary(t, session.tiers[mode], mode, session.source)
    : { applicable: false, note: null, text: '' };

  return (
    <AppDialog onOpenChange={(open) => { if (!open) props.onClose(); }} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent aria-describedby={undefined}
          className="h-[min(900px,calc(100vh-48px))] w-[min(1680px,calc(100vw-48px))]" layout="task">
          <AppDialogTitle className="justify-between gap-6">
            <span>{t('desktop.pdf.compress.title')}</span>
            {session.status === 'ready' ? (
              <span className="min-w-0 truncate text-foreground/55">{session.source.name}</span>
            ) : null}
          </AppDialogTitle>
          <AppDialogBody className="flex min-h-0 flex-1 overflow-hidden !p-0">
            <PanelBody mode={mode} onModeChange={handleModeChange} session={session} />
          </AppDialogBody>
          <PanelFooter applying={applying} onApply={() => void apply()} onClose={props.onClose} summary={summary} />
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

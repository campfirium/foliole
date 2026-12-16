import { useEffect, useRef, useState } from 'react';

import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { applyNodePdfCompression, pdfOriginalFolderFor } from '../../../shared/platform/desktop/pdfCompressActions';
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
  compressedWithoutOption,
  formatTierFooterSummary,
  pickPreferredCompressMode,
  tierButtonValue,
  tierUnavailable
} from './pdfCompressTierView';
import { usePdfCompressSession, type PdfCompressSession } from './usePdfCompressSession';

type ReadySession = Extract<PdfCompressSession, { status: 'ready' }>;

const ZOOM_STEPS = [1, 1.5, 2, 2.5, 3];

function TierHeader(props: {
  mode: PdfCompressMode | null;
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

function useApplyCompression(nodeId: string, session: PdfCompressSession, mode: PdfCompressMode, onApplied: (originalPath: string) => void) {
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
      originalFolder: pdfOriginalFolderFor(locale)
    }).catch(() => null);
    setApplying(false);
    if (result?.status !== 'applied') {
      showAppRuntimeNotice(t('desktop.pdf.compress.applyFailed'), 'error');
      return;
    }
    onApplied(result.original_path);
  };
  return { applying, apply };
}

function PanelBody(props: { mode: PdfCompressMode; noOption: boolean; onModeChange: (mode: PdfCompressMode) => void; session: PdfCompressSession }) {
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
      <TierHeader mode={props.noOption ? null : props.mode} onModeChange={props.onModeChange} onZoomChange={setZoom} session={props.session} zoom={zoom} />
      <PdfCompressPages
        compressed={props.noOption ? props.session.originalUrl : ready?.bytes ?? null}
        compressedPending={tier.status === 'computing'}
        compressedLabel={props.noOption || !ready ? noOptionOr(props.noOption, originalBytes, () => tierButtonValue(t, tier, props.mode, originalBytes)) : formatPdfCompressSize(ready.sizeBytes)}
        compressedTitle={t(props.noOption ? 'desktop.pdf.compress.unchangedPane' : 'desktop.pdf.compress.compressedPane')}
        imagePages={imagePages?.status === 'ready' ? imagePages.outcome.imagePages : []}
        originalUrl={props.session.originalUrl}
        originalLabel={formatPdfCompressSize(originalBytes)}
        zoom={zoom}
      />
    </section>
  );
}

function noOptionOr(noOption: boolean, originalBytes: number, label: () => string) {
  return noOption ? formatPdfCompressSize(originalBytes) : label();
}

function PanelFooter(props: {
  applying: boolean;
  /** Already compressed with nothing left to apply: the action becomes a status and Cancel becomes Close. */
  noOption: boolean;
  onApply: () => void;
  onClose: () => void;
  summary: { applicable: boolean; text: string | null };
}) {
  const { t } = useLocalization();
  return (
    <AppDialogActions>
      <div className="flex min-h-10 w-full items-center gap-4">
        <span className="min-w-0 flex-1 truncate pl-1 text-ui-sm text-foreground/70">{props.summary.text}</span>
        {props.noOption ? (
          <span className="min-w-32 text-center text-ui-sm text-foreground/45">{t('desktop.pdf.compress.alreadyCompressed')}</span>
        ) : (
          <ReviewOverlayActionButton
            className="min-w-32 font-medium text-foreground/86"
            disabled={!props.summary.applicable}
            label={t('desktop.pdf.compress.apply')}
            loading={props.applying}
            loadingLabel={t('desktop.pdf.compress.applying')}
            onClick={props.onApply}
          />
        )}
        <ReviewOverlayDivider />
        <ReviewOverlayActionButton className="min-w-24 text-foreground/68" disabled={props.applying}
          label={t(props.noOption ? 'desktop.pdf.compress.close' : 'desktop.pdf.compress.cancel')} onClick={props.onClose} />
      </div>
    </AppDialogActions>
  );
}

export function PdfCompressPanel(props: { nodeId: string; onApplied: (originalPath: string) => void; onClose: () => void }) {
  const { t } = useLocalization();
  const session = usePdfCompressSession(props.nodeId);
  const [mode, setMode] = useState<PdfCompressMode>('smaller');
  const userPickedRef = useRef(false);
  const { applying, apply } = useApplyCompression(props.nodeId, session, mode, props.onApplied);

  useEffect(() => {
    userPickedRef.current = false;
    setMode('smaller');
  }, [props.nodeId]);

  useEffect(() => {
    if (session.status !== 'ready' || userPickedRef.current) return;
    // A compressed topic can only drop to its text layer, so that tier is chosen while it is still computing.
    const preferred = pickPreferredCompressMode(session.tiers, session.source.size_bytes)
      ?? (session.source.has_original_backup ? 'textOnly' : null);
    if (preferred && preferred !== mode) setMode(preferred);
  }, [mode, session]);

  const handleModeChange = (next: PdfCompressMode) => {
    userPickedRef.current = true;
    setMode(next);
  };

  const noOption = session.status === 'ready' && compressedWithoutOption(session.tiers, session.source);
  const summary = session.status === 'ready' && !noOption
    ? formatTierFooterSummary(t, session.tiers[mode], mode, session.source)
    : { applicable: false, text: null };

  return (
    <AppDialog onOpenChange={(open) => { if (!open) props.onClose(); }} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent aria-describedby={undefined}
          className="h-[min(900px,calc(100vh-48px))] w-[min(1680px,calc(100vw-48px))]" layout="task">
          <AppDialogTitle>{t('desktop.pdf.compress.title')}</AppDialogTitle>
          <AppDialogBody className="flex min-h-0 flex-1 overflow-hidden !p-0">
            <PanelBody mode={mode} noOption={noOption} onModeChange={handleModeChange} session={session} />
          </AppDialogBody>
          <PanelFooter applying={applying} noOption={noOption} onApply={() => void apply()} onClose={props.onClose} summary={summary} />
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

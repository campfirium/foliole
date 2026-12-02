import { Hand, X } from 'lucide-react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { AppDialog, AppDialogContent, AppDialogOverlay, AppDialogPortal, AppDialogTitle, AppIconButton } from '../../../shared/ui';
import { imageFocusMaskStyle } from '../model/markdownImageFocus';
import type { MarkdownImagePreviewRequest } from '../model/markdownImagePreview';

import { MarkdownImagePreviewSelection } from './MarkdownImagePreviewSelection';
import { MarkdownImagePreviewViewport } from './MarkdownImagePreviewViewport';
import { MarkdownImagePreviewZoomStage } from './MarkdownImagePreviewZoomStage';

function resolveRegionState(props: { hiddenRegionIds: Set<string>; outlinedRegionIds: Set<string>; regionId: string }) {
  if (props.hiddenRegionIds.has(props.regionId)) {
    return 'hidden';
  }
  if (props.outlinedRegionIds.has(props.regionId)) {
    return 'outlined';
  }
  return 'normal';
}

interface MarkdownImagePreviewDialogProps {
  fullscreen?: boolean;
  image: MarkdownImagePreviewRequest | null;
  onOpenChange: (open: boolean) => void;
}

function renderPreviewImage(
  image: MarkdownImagePreviewRequest,
  hiddenRegionIds: Set<string>,
  outlinedRegionIds: Set<string>,
  fullscreen = false
) {
  return (
    <div
      className="relative inline-flex max-h-full max-w-full items-center justify-center shadow-[var(--shadow-image-preview)]"
      onClick={(event) => event.stopPropagation()}
    >
      <img alt={image.alt || 'Image preview'} draggable={fullscreen ? false : undefined}
        className={fullscreen ? 'block max-h-[var(--preview-height)] max-w-[var(--preview-width)] object-contain' : 'block max-h-[88vh] max-w-[88vw] object-contain'} src={image.src} />
      {image.focus && <div aria-hidden="true" style={imageFocusMaskStyle(image.focus)} />}
      {image.presentation?.regions?.length ? (
        <div aria-hidden="true" className="cm-md-image-cloze-regions z-local-raised">
          {image.presentation.regions.map((region) => (
            <div
              className="cm-md-image-cloze-region"
              data-region-id={region.id}
              data-region-state={resolveRegionState({ hiddenRegionIds, outlinedRegionIds, regionId: region.id })}
              key={region.id}
              style={{
                left: `${region.x * 100}%`,
                top: `${region.y * 100}%`,
                width: `${region.width * 100}%`,
                height: `${region.height * 100}%`
              }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function keepPreviewOpenForEditing(event: KeyboardEvent) {
  if (event.target instanceof Element && event.target.closest('[data-image-preview-annotation-host], .cm-md-image-region-controls')) {
    event.preventDefault();
  }
}

function ZoomablePreview({ image, onDismiss }: { image: MarkdownImagePreviewRequest | null; onDismiss: () => void }) {
  const t = useTranslation();
  const hiddenRegionIds = new Set(image?.presentation?.hiddenRegionIds ?? []);
  const outlinedRegionIds = new Set(image?.presentation?.outlinedRegionIds ?? []);
  return (
    <MarkdownImagePreviewZoomStage
      className="relative flex h-full w-full cursor-zoom-out items-center justify-center p-0"
      editable={Boolean(image?.mountEditor)}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onDismiss();
        }
      }}
    >
      {({ panMode, scale, setPanMode, style }) => <>
        <div className="absolute right-4 top-4 z-local-raised flex flex-col gap-2">
          <AppIconButton
            className="bg-[var(--app-floating-surface-bg)] text-foreground hover:bg-[var(--app-floating-item-hover-bg)]"
            icon={<X aria-hidden="true" size={16} strokeWidth={2} />}
            label={t('desktop.editorPreview.closeImage')}
            onClick={onDismiss}
          />
          {image?.mountEditor ? <AppIconButton
            aria-pressed={panMode}
            className={`bg-[var(--app-floating-surface-bg)] text-foreground hover:bg-[var(--app-floating-item-hover-bg)]${panMode ? ' ring-1 ring-current' : ''}`}
            icon={<Hand aria-hidden="true" size={16} strokeWidth={2} />}
            label={t('desktop.editorPreview.moveImage')}
            onClick={() => setPanMode(!panMode)}
          /> : null}
        </div>
        {image?.mountEditor ? (
          <MarkdownImagePreviewSelection mountEditor={image.mountEditor} style={style} />
        ) : image ? (
          <div data-image-preview-content style={{ ...style, scale: String(scale) }}>
            {renderPreviewImage(image, hiddenRegionIds, outlinedRegionIds)}
          </div>
        ) : null}
      </>}
    </MarkdownImagePreviewZoomStage>
  );
}

export function MarkdownImagePreviewDialog(props: MarkdownImagePreviewDialogProps) {
  const t = useTranslation();
  const hiddenRegionIds = new Set(props.image?.presentation?.hiddenRegionIds ?? []);
  const outlinedRegionIds = new Set(props.image?.presentation?.outlinedRegionIds ?? []);
  const handleDismiss = () => props.onOpenChange(false);

  if (props.fullscreen) {
    return <AppDialog open={Boolean(props.image)} onOpenChange={props.onOpenChange}>
      <AppDialogPortal>
        <AppDialogContent placement="fullscreen" aria-describedby={undefined}
          className="z-preview-dialog flex flex-col overflow-hidden rounded-none border-0 bg-canvas p-0 pb-[env(safe-area-inset-bottom)] shadow-none"
          onClick={event => event.stopPropagation()}
          onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()}>
          <AppDialogTitle className="sr-only">{t('desktop.editorPreview.imageTitle')}</AppDialogTitle>
          <div className="flex shrink-0 justify-end pb-1 pl-[env(safe-area-inset-left)] pr-[max(0.5rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))]">
            <AppIconButton className="size-11" icon={<X aria-hidden="true" size={20} />}
              label={t('desktop.editorPreview.closeImage')} onClick={handleDismiss} />
          </div>
          {props.image ? <MarkdownImagePreviewViewport key={props.image.src}>
            {renderPreviewImage(props.image, hiddenRegionIds, outlinedRegionIds, true)}
          </MarkdownImagePreviewViewport> : null}
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>;
  }

  return (
    <AppDialog onOpenChange={props.onOpenChange} open={Boolean(props.image)}>
      <AppDialogPortal>
        <AppDialogOverlay className="bg-[var(--app-floating-overlay-bg)]" />
        <AppDialogContent
          aria-describedby={undefined}
          onEscapeKeyDown={keepPreviewOpenForEditing}
          className="left-4 top-4 right-4 bottom-4 z-preview-dialog max-w-none translate-x-0 translate-y-0 overflow-visible border-transparent bg-transparent p-0 shadow-none"
        >
          <AppDialogTitle className="sr-only">{t('desktop.editorPreview.imageTitle')}</AppDialogTitle>
          <ZoomablePreview key={props.image?.src} image={props.image} onDismiss={handleDismiss} />
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

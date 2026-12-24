import { Maximize2, Minimize2 } from 'lucide-react';
import { useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

import { useAppearanceSettings } from '../../features/settings/context/AppearanceSettingsProvider';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import type { ExternalDocumentImportResult } from '../../shared/platform/externalDocumentImportRepository';
import type { ExternalDocumentPreview } from '../../shared/platform/externalDocumentPreviewRepository';
import type { ExternalLinkOpenRequest } from '../../shared/platform/externalLinkOpenRequest';
import { AppButton, AppEmptyState, AppIconButton, AppLoadingState } from '../../shared/ui';
import { useDismissibleSurface } from '../../shared/ui/useDismissibleSurface';

import { useOpenImportedExternalDocument } from './externalDocumentImportState';
import type { ExternalDocumentPreviewRequest } from './externalDocumentPreviewState';
import { useExternalSearchPreviewDocument } from './externalSearchPreviewState';
import { FloatingWindow } from './FloatingWindow';
import { LazyLinkPanelStack } from './LazyLinkPanelStack';
import { MarkdownEditorWithContextMenu } from './MarkdownEditorWithContextMenu';
import { useExternalLinkPanels } from './useExternalLinkPanels';
import { useFloatingWindow } from './useFloatingWindow';

interface ExternalDocumentPreviewPanelProps {
  onClose: () => void;
  onOpenImportedNode: (result: ExternalDocumentImportResult) => void;
  onOpenInExternalLibrary: (request: ExternalDocumentPreviewRequest) => void;
  request: ExternalDocumentPreviewRequest | null;
}

export function ExternalDocumentPreviewPanel(props: ExternalDocumentPreviewPanelProps) {
  const { editorAppearanceKey } = useAppearanceSettings();
  useDismissibleSurface({ enabled: Boolean(props.request), onDismiss: props.onClose });
  const { error, isLoading, preview, retry } = useExternalSearchPreviewDocument(props.request?.absolutePath ?? null);
  const { handleImport, isImporting } = useOpenImportedExternalDocument(preview, props.onOpenImportedNode);

  if (!props.request) {
    return null;
  }

  const request = props.request;

  return (
    <PreviewWindow
      error={error}
      editorAppearanceKey={editorAppearanceKey}
      isImporting={isImporting}
      isLoading={isLoading}
      onImport={() => void handleImport()}
      onOpenInExternalLibrary={() => {
        props.onOpenInExternalLibrary(request);
        props.onClose();
      }}
      onRetry={retry}
      preview={preview}
      request={request}
    />
  );
}

function PreviewWindow(args: {
  error: string | null;
  editorAppearanceKey: string;
  isImporting: boolean;
  isLoading: boolean;
  onImport: () => void;
  onOpenInExternalLibrary: () => void;
  onRetry: () => void;
  preview: ExternalDocumentPreview | null;
  request: ExternalDocumentPreviewRequest;
}) {
  const t = useTranslation();
  const frame = useFloatingWindow({ sizeKey: 'externalDocumentPreviewPanelSize' });
  const contentAreaRef = useRef<HTMLDivElement | null>(null);
  const { handleCloseExternalLink, handleLinkPanelStateChange, handleOpenExternalLink, linkPanels } = useExternalLinkPanels();

  return (
    <div aria-label={t('desktop.externalLibrary.preview.panel')} className="pointer-events-none fixed inset-0 z-workspace-overlay">
      <FloatingWindow onResizeStart={frame.startResize} rect={frame.rect}>
        <PreviewHeader
          fileLabel={args.preview?.fileName ?? args.request.absolutePath.split('/').at(-1) ?? t('desktop.externalLibrary.preview.documentFallback')}
          isFullscreen={frame.isFullscreen}
          isImporting={args.isImporting}
          pathLabel={args.preview?.relativePath ?? args.request.absolutePath}
          onDragStart={frame.startMove}
          onImport={args.onImport}
          onOpenInExternalLibrary={args.onOpenInExternalLibrary}
          onToggleFullscreen={frame.toggleFullscreen}
          ready={Boolean(args.preview)}
        />
        <div className="relative min-h-0 flex-1 bg-canvas" ref={contentAreaRef}>
          <PreviewBody
            error={args.error}
            editorAppearanceKey={args.editorAppearanceKey}
            isLoading={args.isLoading}
            onOpenExternalLink={handleOpenExternalLink}
            onRetry={args.onRetry}
            preview={args.preview}
          />
          <LazyLinkPanelStack
            anchorRootRef={contentAreaRef}
            onClose={handleCloseExternalLink}
            onStateChange={handleLinkPanelStateChange}
            panels={linkPanels}
          />
        </div>
      </FloatingWindow>
    </div>
  );
}

function PreviewHeader(args: {
  fileLabel: string;
  isFullscreen: boolean;
  isImporting: boolean;
  onDragStart: (event: ReactPointerEvent<HTMLElement>) => void;
  onImport: () => void;
  onOpenInExternalLibrary: () => void;
  onToggleFullscreen: () => void;
  pathLabel: string;
  ready: boolean;
}) {
  const t = useTranslation();
  return (
    <header
      className="flex cursor-move items-start justify-between gap-3 border-b border-[var(--app-floating-divider-color)] bg-[var(--app-floating-muted-bg)] px-4 py-3"
      onPointerDown={args.onDragStart}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-foreground">{args.fileLabel}</div>
        <div className="mt-1 truncate text-xs text-foreground/60">{args.pathLabel}</div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <AppButton disabled={args.isImporting || !args.ready} onClick={args.onImport} size="sm">
          {t('desktop.externalLibrary.preview.import')}
        </AppButton>
        <AppButton disabled={!args.ready} onClick={args.onOpenInExternalLibrary} size="sm" variant="ghost">
          {t('desktop.externalLibrary.preview.openInLibrary')}
        </AppButton>
        <AppIconButton
          icon={args.isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          label={args.isFullscreen ? t('desktop.externalLibrary.preview.restore') : t('desktop.externalLibrary.preview.fullscreen')}
          onClick={args.onToggleFullscreen}
        />
      </div>
    </header>
  );
}

function PreviewBody(args: {
  error: string | null;
  editorAppearanceKey: string;
  isLoading: boolean;
  onOpenExternalLink: (request: ExternalLinkOpenRequest) => void;
  onRetry: () => void;
  preview: ExternalDocumentPreview | null;
}) {
  const t = useTranslation();
  if (args.isLoading) {
    return (
      <div className="flex h-full items-center justify-center px-6">
        <AppLoadingState />
      </div>
    );
  }

  if (args.error) {
    return (
      <div className="flex h-full items-center justify-center px-6">
        <AppEmptyState
          action={
            <AppButton onClick={args.onRetry} size="sm">
              {t('desktop.externalLibrary.retry')}
            </AppButton>
          }
          description={t('desktop.externalLibrary.fileUnavailable.description')}
          title={t('desktop.externalLibrary.fileUnavailable.title')}
        />
      </div>
    );
  }

  if (!args.preview) {
    return (
      <div className="flex h-full items-center justify-center px-6">
        <AppLoadingState />
      </div>
    );
  }

  return (
    <MarkdownEditorWithContextMenu
      article
      menuTitle={args.preview.fileName}
      blockImageMaxHeightOverride={520}
      blockImageWidthOverride="min(100%, 40rem)"
      className="h-full"
      key={`external-floating-${args.editorAppearanceKey}-${args.preview.absolutePath}`}
      nodeId={null}
      onChange={() => undefined}
      onOpenExternalLink={args.onOpenExternalLink}
      readOnly
      value={args.preview.content}
    />
  );
}

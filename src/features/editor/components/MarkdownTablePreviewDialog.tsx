import { X } from 'lucide-react';
import type { SyntheticEvent } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { AppButton, AppDialog, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent, AppDialogOverlay, AppDialogPortal, AppDialogTitle, AppIconButton } from '../../../shared/ui';
import type { MarkdownTablePreviewRequest } from '../model/markdownTablePreview';
import { resolveTablePreviewFullscreenMinWidth, resolveTablePreviewPanelWidth } from '../model/markdownTablePreviewLayout';

import { MarkdownTablePreviewHighlightAction } from './MarkdownTablePreviewHighlightAction';
import { MarkdownTablePreviewTable } from './MarkdownTablePreviewTable';
import { MarkdownTablePreviewZoomViewport } from './MarkdownTablePreviewZoomViewport';
import { useMarkdownTablePreviewHighlight, type MarkdownTablePreviewSource } from './useMarkdownTablePreviewHighlight';
import { MarkdownTablePreviewSelectionLayer, useMarkdownTablePreviewSelection } from './useMarkdownTablePreviewSelection';

interface MarkdownTablePreviewDialogProps {
  fullscreen?: boolean;
  onOpenChange: (open: boolean) => void;
  source?: MarkdownTablePreviewSource;
  table: MarkdownTablePreviewRequest | null;
}

type PreviewLayoutProps = MarkdownTablePreviewDialogProps & {
  highlight: ReturnType<typeof useMarkdownTablePreviewHighlight>;
  selection: ReturnType<typeof useMarkdownTablePreviewSelection>;
};

function renderPreviewTable({ highlight, selection, table }: PreviewLayoutProps) {
  if (!table) return null;
  return (
    <div onClick={highlight.onTableClick}>
      <MarkdownTablePreviewTable decorations={selection.decorate(highlight.decorations)} ref={highlight.root} table={table.table} />
    </div>
  );
}

// The portal still bubbles through React to the article, which would read these as reading gestures.
const keepInPreview = (event: SyntheticEvent) => event.stopPropagation();
const previewEventBoundary = {
  onClick: keepInPreview,
  onContextMenu: keepInPreview,
  onPointerCancel: keepInPreview,
  onPointerDown: keepInPreview,
  onPointerMove: keepInPreview,
  onPointerUp: keepInPreview,
  onTouchMove: keepInPreview,
  onWheel: keepInPreview
};

function FullscreenTablePreview(props: PreviewLayoutProps) {
  const t = useTranslation();
  const { host, dismissRef } = props.selection;
  return (
    <AppDialogContent
      aria-describedby={undefined}
      // A selection layer opens menus and dialogs of its own, which have to land above the preview.
      className={`${host ? 'z-modal' : 'z-preview-dialog'} flex flex-col overflow-hidden rounded-none border-0 bg-canvas p-0 pb-[env(safe-area-inset-bottom)] shadow-none`}
      onEscapeKeyDown={(event) => { if (dismissRef.current?.()) event.preventDefault(); }}
      placement="fullscreen"
      {...previewEventBoundary}
    >
      <div className="flex shrink-0 items-center justify-between gap-3 pb-1 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))]">
        <AppDialogTitle>{t('desktop.editorPreview.tableTitle')}</AppDialogTitle>
        <AppIconButton className="size-11" icon={<X aria-hidden="true" size={20} />}
          label={t('shared.close')} onClick={() => props.onOpenChange(false)} />
      </div>
      {props.table ? (
        <div className="flex min-h-0 flex-1 flex-col px-3">
          <MarkdownTablePreviewZoomViewport minContentWidth={resolveTablePreviewFullscreenMinWidth(props.table.table)}>
            {renderPreviewTable(props)}
          </MarkdownTablePreviewZoomViewport>
        </div>
      ) : null}
      {host && props.table ? (
        <MarkdownTablePreviewSelectionLayer host={host} onClosePreview={() => props.onOpenChange(false)}
          root={props.highlight.root} selection={props.selection} />
      ) : <MarkdownTablePreviewHighlightAction className="shrink-0 px-4 py-2" highlight={props.highlight} />}
    </AppDialogContent>
  );
}

function PanelTablePreview(props: PreviewLayoutProps) {
  const t = useTranslation();
  return (
    <AppDialogContent
      aria-describedby={undefined}
      className="z-preview-dialog max-w-none"
      layout="task"
      style={props.table ? { width: resolveTablePreviewPanelWidth(props.table.table) } : undefined}
      {...previewEventBoundary}
    >
      <AppDialogTitle>{t('desktop.editorPreview.tableTitle')}</AppDialogTitle>
      <AppDialogBody className="relative max-h-[calc(88vh-7rem)] overflow-hidden !p-0">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-local-overlay h-8 bg-[var(--app-floating-surface-bg)]" />
        <div className="app-scrollbar max-h-[calc(88vh-7rem)] overflow-y-auto overflow-x-hidden px-10 pb-8 pt-8 [--app-scrollbar-thumb-color:rgb(var(--role-ink-rgb)/0.04)] [--app-scrollbar-thumb-hover-color:rgb(var(--role-ink-rgb)/0.12)]">
          {renderPreviewTable(props)}
        </div>
      </AppDialogBody>
      <AppDialogActions><MarkdownTablePreviewHighlightAction highlight={props.highlight} /><AppDialogClose asChild><AppButton>{t('shared.close')}</AppButton></AppDialogClose></AppDialogActions>
    </AppDialogContent>
  );
}

const NO_SOURCE: MarkdownTablePreviewSource = { content: '', decorations: undefined, nodeId: null };

export function MarkdownTablePreviewDialog(props: MarkdownTablePreviewDialogProps) {
  const highlight = useMarkdownTablePreviewHighlight(props.table?.table, props.source ?? NO_SOURCE);
  const selection = useMarkdownTablePreviewSelection(props.table?.table, props.source ?? NO_SOURCE);
  const layoutProps = { ...props, highlight, selection };
  return (
    <AppDialog onOpenChange={props.onOpenChange} open={Boolean(props.table)}>
      <AppDialogPortal>
        <AppDialogOverlay className="bg-[var(--app-floating-overlay-bg)]" />
        {props.fullscreen ? <FullscreenTablePreview {...layoutProps} /> : <PanelTablePreview {...layoutProps} />}
      </AppDialogPortal>
    </AppDialog>
  );
}

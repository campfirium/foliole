import { X } from 'lucide-react';
import type { SyntheticEvent } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { AppButton, AppDialog, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent, AppDialogOverlay, AppDialogPortal, AppDialogTitle, AppIconButton } from '../../../shared/ui';
import { buildFootnotePresentation } from '../model/footnotePresentation';
import { tokenizeMarkdownTableInlineText } from '../model/markdownTableInline';
import { getMarkdownTableCellAnchorClasses } from '../model/markdownTablePlans';
import type { MarkdownTablePreviewRequest } from '../model/markdownTablePreview';
import {
  resolveTablePreviewColumnPercents,
  resolveTablePreviewFullscreenMinWidth,
  resolveTablePreviewPanelWidth
} from '../model/markdownTablePreviewLayout';

import { MarkdownTablePreviewZoomViewport } from './MarkdownTablePreviewZoomViewport';

const tableClassName =
  'w-full table-fixed border-separate border-spacing-0 border-y border-border-strong/70 text-left [font-size:var(--content-panel-font-size,1.0625rem)] [line-height:var(--content-panel-line-height,1.75)]';
const cellClassName =
  'min-w-[2ch] whitespace-normal border-b border-border/45 px-3 py-2 text-left align-top break-words [overflow-wrap:anywhere]';
const headerCellClassName = `${cellClassName} sticky top-0 z-local-overlay border-b border-border-strong/70 bg-canvas font-semibold`;
interface MarkdownTablePreviewDialogProps {
  fullscreen?: boolean;
  onOpenChange: (open: boolean) => void;
  table: MarkdownTablePreviewRequest | null;
}

function renderPreviewTable(preview: MarkdownTablePreviewRequest) {
  const columnCount = Math.max(preview.table.columnCount, 1);

  return (
    <table className={tableClassName}>
      {renderColumnGroup(resolveTablePreviewColumnPercents(preview.table))}
      <tbody>
        {preview.table.rows.map((row, rowIndex) => renderTableRow(preview, row, columnCount, rowIndex))}
      </tbody>
    </table>
  );
}

function renderColumnGroup(columnWidths: number[]) {
  return (
    <colgroup>
      {columnWidths.map((width, index) => (
        <col key={index} style={{ width: `${width.toFixed(2)}%` }} />
      ))}
    </colgroup>
  );
}

function renderTableRow(
  preview: MarkdownTablePreviewRequest,
  previewRow: MarkdownTablePreviewRequest['table']['rows'][number],
  columnCount: number,
  rowIndex: number
) {
  return (
    <tr className="last:[&_td]:border-b-0" key={rowIndex}>
      {Array.from({ length: columnCount }, (_, columnIndex) => {
        const cell = previewRow.cells[columnIndex] ?? { align: null, from: previewRow.to, text: '', to: previewRow.to };
        const Tag = previewRow.kind === 'header' ? 'th' : 'td';
        return (
          <Tag
            className={resolveCellClassName(preview, cell, previewRow.kind === 'header')}
            key={columnIndex}
            style={cell.align ? { textAlign: cell.align } : undefined}
          >
            {renderCellInlineContent(cell.text.trim(), preview.table.linkReferences)}
          </Tag>
        );
      })}
    </tr>
  );
}

function resolveCellClassName(
  preview: MarkdownTablePreviewRequest,
  cell: MarkdownTablePreviewRequest['table']['rows'][number]['cells'][number],
  isHeader: boolean
) {
  const classNames = [isHeader ? headerCellClassName : cellClassName];
  const { hasCloze, hasHighlight } = getMarkdownTableCellAnchorClasses(cell, preview.table.anchorDecorations);
  if (hasHighlight) classNames.push('cm-md-highlight');
  if (hasCloze) classNames.push('cm-md-cloze');
  return classNames.join(' ');
}

function renderCellInlineContent(
  text: string,
  references: MarkdownTablePreviewRequest['table']['linkReferences'] = new Map()
) {
  return tokenizeMarkdownTableInlineText(text, references).map((token, index) => {
    if (token.kind === 'emphasis') {
      return <em className="cm-md-emphasis" key={index} style={{ fontSynthesisStyle: 'none' }}>{token.text}</em>;
    }
    if (token.kind === 'strong') return <strong className="cm-md-strong" key={index}>{token.text}</strong>;
    if (token.kind === 'strikethrough') return <s className="cm-md-strikethrough" key={index}>{token.text}</s>;
    if (token.kind === 'sourceHighlight') return <mark className="cm-md-source-highlight" key={index}>{token.text}</mark>;
    if (token.kind === 'inlineCode') return <code className="cm-md-inline-code" key={index}>{token.text}</code>;
    if (token.kind === 'autolink' || token.kind === 'link') {
      return <span className="cm-md-link-text" data-md-link-url={token.href} key={index}>{token.text}</span>;
    }
    if (token.kind === 'unsafeLink') {
      return <span className="cm-md-link-text cm-md-link-text-unsafe" key={index}>{token.text}</span>;
    }
    if (token.kind === 'footnote') return renderFootnoteInlineContent(token.label, token.note, index);
    if (token.kind === 'wikiLink') {
      return <span className="cm-md-link-text" data-md-link-node-title={token.title} key={index}>{token.text}</span>;
    }
    if (token.kind === 'embed') {
      return <span className="cm-md-link-text" data-md-embed-target={token.target} key={index}>{token.text}</span>;
    }
    return token.text;
  });
}

function renderFootnoteInlineContent(label: string, note: string | null, key: number) {
  const presentation = buildFootnotePresentation({ label, note });
  return (
    <span className="cm-md-footnote-widget" data-md-footnote-label={presentation.label} data-md-footnote-status={presentation.status} key={key}>
      <span className="cm-md-footnote-marker" aria-label={presentation.ariaLabel} title={presentation.note ?? undefined}>{presentation.label}</span>
    </span>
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

function FullscreenTablePreview(props: MarkdownTablePreviewDialogProps) {
  const t = useTranslation();
  return (
    <AppDialogContent
      aria-describedby={undefined}
      className="z-preview-dialog flex flex-col overflow-hidden rounded-none border-0 bg-canvas p-0 pb-[env(safe-area-inset-bottom)] shadow-none"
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
            {renderPreviewTable(props.table)}
          </MarkdownTablePreviewZoomViewport>
        </div>
      ) : null}
    </AppDialogContent>
  );
}

function PanelTablePreview(props: MarkdownTablePreviewDialogProps) {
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
          {props.table ? renderPreviewTable(props.table) : null}
        </div>
      </AppDialogBody>
      <AppDialogActions><AppDialogClose asChild><AppButton>{t('shared.close')}</AppButton></AppDialogClose></AppDialogActions>
    </AppDialogContent>
  );
}

export function MarkdownTablePreviewDialog(props: MarkdownTablePreviewDialogProps) {
  return (
    <AppDialog onOpenChange={props.onOpenChange} open={Boolean(props.table)}>
      <AppDialogPortal>
        <AppDialogOverlay className="bg-[var(--app-floating-overlay-bg)]" />
        {props.fullscreen ? <FullscreenTablePreview {...props} /> : <PanelTablePreview {...props} />}
      </AppDialogPortal>
    </AppDialog>
  );
}

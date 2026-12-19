import type { MouseEvent as ReactMouseEvent } from 'react';

import type { FolderListFieldMaxLines, FolderListFieldStyle } from '../../../lib/platform/folderListViewLook';
import type { FolderListShownLine, FolderListShownPiece } from '../../features/nodes/model/folderListLines';
import { TruncatedTextTooltip } from '../../shared/ui';

const CLAMP_CLASSES: Record<FolderListFieldMaxLines, string> = {
  0: 'block whitespace-normal break-words',
  1: 'block truncate',
  2: 'line-clamp-2 break-words',
  4: 'line-clamp-4 break-words'
};

const LIST_STYLE_CLASSES: Record<FolderListFieldStyle, string> = {
  body: 'text-[15px] leading-7 text-foreground/74',
  muted: 'text-[13px] leading-5 text-foreground/56',
  primary: 'text-[17px] font-normal leading-7 text-foreground'
};

const CARD_STYLE_CLASSES: Record<FolderListFieldStyle, string> = {
  body: 'text-[13px] leading-[20px] text-foreground/72',
  muted: 'text-[12px] leading-[18px] text-foreground/54',
  primary: 'text-[14.5px] font-medium leading-[21px] text-foreground'
};

const LIST_LINE_HEIGHT_PX: Record<FolderListFieldStyle, number> = { body: 28, muted: 20, primary: 28 };
const CARD_LINE_HEIGHT_PX: Record<FolderListFieldStyle, number> = { body: 20, muted: 18, primary: 21 };

function pieceTestId(piece: Extract<FolderListShownPiece, { kind: 'field' }>, nodeId: string) {
  if (piece.field === 'title') return `folder-list-title-${nodeId}`;
  if (piece.field === 'opening') return `folder-list-excerpt-${nodeId}`;
  if (piece.field === 'dateImported' || piece.field === 'dateSaved' || piece.field === 'dateLastOpened') {
    return `folder-list-date-${nodeId}`;
  }
  return `folder-list-meta-${nodeId}`;
}

function reservedMinHeight(piece: Extract<FolderListShownPiece, { kind: 'field' }>, compact: boolean) {
  if (!piece.reserveSpace || piece.maxLines === 0) return undefined;
  const linePx = (compact ? CARD_LINE_HEIGHT_PX : LIST_LINE_HEIGHT_PX)[piece.style];
  return piece.maxLines * linePx;
}

function PieceView({ compact, nodeId, onOpenTitle, piece }: {
  compact: boolean;
  nodeId: string;
  onOpenTitle?: ((event: ReactMouseEvent) => void) | undefined;
  piece: FolderListShownPiece;
}) {
  if (piece.kind === 'text') {
    return <span className={compact ? 'shrink-0 text-[12px] leading-[18px] text-foreground/52' : 'shrink-0 text-[13px] leading-5 text-foreground/52'}>{piece.text}</span>;
  }
  const styleClass = (compact ? CARD_STYLE_CLASSES : LIST_STYLE_CLASSES)[piece.style];
  const clampClass = CLAMP_CLASSES[piece.maxLines];
  const testId = pieceTestId(piece, nodeId);
  const minHeight = reservedMinHeight(piece, compact);
  const boxStyle = minHeight ? { minHeight } : undefined;
  const shownText = piece.text || '\u00a0';
  if (piece.field === 'title') {
    const content = (
      <TruncatedTextTooltip
        className={`min-w-0 max-w-full align-top ${clampClass} ${styleClass}`}
        data-testid={testId}
        style={boxStyle}
        text={piece.text}
      >
        {shownText}
      </TruncatedTextTooltip>
    );
    if (!onOpenTitle) return content;
    return (
      <button
        aria-label={`Open ${piece.text}`}
        className="block min-w-0 max-w-full cursor-pointer text-left align-top transition-colors hover:text-[rgb(var(--role-accent-rgb))] hover:underline hover:underline-offset-4"
        onClick={(event) => {
          event.stopPropagation();
          onOpenTitle(event);
        }}
        type="button"
      >
        {content}
      </button>
    );
  }
  return (
    <span
      aria-hidden={piece.text ? undefined : true}
      className={`min-w-0 max-w-full align-top ${clampClass} ${styleClass}`}
      data-testid={testId}
      style={boxStyle}
    >
      {shownText}
    </span>
  );
}

/** Renders one resolved line with its left and right aligned field groups. */
export function FolderListLineRow({ compact, line, nodeId, onOpenTitle }: {
  compact: boolean;
  line: Exclude<FolderListShownLine, { kind: 'image' }>;
  nodeId: string;
  onOpenTitle?: (event: ReactMouseEvent) => void;
}) {
  const singleLeft = line.left.length === 1;
  return (
    <span className="flex min-w-0 items-start gap-2.5">
      <span className={`flex min-w-0 flex-1 items-baseline gap-x-1 gap-y-0.5 ${singleLeft ? 'overflow-hidden' : 'flex-wrap'}`}>
        {line.left.map((piece, index) => (
          <PieceView compact={compact} key={index} nodeId={nodeId} onOpenTitle={onOpenTitle} piece={piece} />
        ))}
      </span>
      {line.right.length > 0 ? (
        <span className="flex shrink-0 items-baseline justify-end gap-x-1 whitespace-nowrap text-right">
          {line.right.map((piece, index) => (
            <PieceView compact={compact} key={index} nodeId={nodeId} onOpenTitle={onOpenTitle} piece={piece} />
          ))}
        </span>
      ) : null}
    </span>
  );
}

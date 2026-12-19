import type { FolderListFieldMaxLines, FolderListFieldStyle } from '../../../lib/platform/folderListViewLook';
import type { FolderListShownLine, FolderListShownPiece } from '../../features/nodes/model/folderListLines';
import { TruncatedTextTooltip } from '../../shared/ui';

const CLAMP_CLASSES: Record<FolderListFieldMaxLines, string> = {
  0: '',
  1: 'line-clamp-1',
  2: 'line-clamp-2',
  4: 'line-clamp-4'
};

const LIST_STYLE_CLASSES: Record<FolderListFieldStyle, string> = {
  body: 'text-[15px] leading-7 text-foreground/74',
  muted: 'text-[13px] leading-5 text-foreground/56',
  primary: 'text-[17px] font-normal leading-7 text-foreground'
};

const CARD_STYLE_CLASSES: Record<FolderListFieldStyle, string> = {
  body: 'text-[13px] leading-[21px] text-foreground/74',
  muted: 'text-[12px] leading-[18px] text-foreground/56',
  primary: 'text-[15px] font-normal leading-[22px] text-foreground'
};

function pieceTestId(piece: Extract<FolderListShownPiece, { kind: 'field' }>, nodeId: string) {
  if (piece.field === 'title') return `folder-list-title-${nodeId}`;
  if (piece.field === 'opening') return `folder-list-excerpt-${nodeId}`;
  if (piece.field === 'dateImported' || piece.field === 'dateSaved' || piece.field === 'dateLastOpened') {
    return `folder-list-date-${nodeId}`;
  }
  return `folder-list-meta-${nodeId}`;
}

function PieceView({ compact, nodeId, piece }: { compact: boolean; nodeId: string; piece: FolderListShownPiece }) {
  if (piece.kind === 'text') {
    return <span className={compact ? 'text-[12px] leading-[18px] text-foreground/52' : 'text-[13px] leading-5 text-foreground/52'}>{piece.text}</span>;
  }
  const styleClass = (compact ? CARD_STYLE_CLASSES : LIST_STYLE_CLASSES)[piece.style];
  const clampClass = CLAMP_CLASSES[piece.maxLines];
  const testId = pieceTestId(piece, nodeId);
  if (piece.field === 'title') {
    return (
      <TruncatedTextTooltip
        className={`block min-w-0 break-words ${clampClass} ${styleClass}`}
        data-testid={testId}
        text={piece.text}
      >
        {piece.text}
      </TruncatedTextTooltip>
    );
  }
  return (
    <span className={`min-w-0 break-words ${clampClass} ${styleClass}`} data-testid={testId}>
      {piece.text}
    </span>
  );
}

/** Renders one resolved line with its left and right aligned field groups. */
export function FolderListLineRow({ compact, line, nodeId }: {
  compact: boolean;
  line: Exclude<FolderListShownLine, { kind: 'image' }>;
  nodeId: string;
}) {
  return (
    <span className="flex min-w-0 items-baseline gap-3">
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1 gap-y-0.5">
        {line.left.map((piece, index) => <PieceView compact={compact} key={index} nodeId={nodeId} piece={piece} />)}
      </span>
      {line.right.length > 0 ? (
        <span className="flex max-w-[50%] shrink-0 items-baseline justify-end gap-x-1 text-right">
          {line.right.map((piece, index) => <PieceView compact={compact} key={index} nodeId={nodeId} piece={piece} />)}
        </span>
      ) : null}
    </span>
  );
}

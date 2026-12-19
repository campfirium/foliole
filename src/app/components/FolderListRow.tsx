import './FolderListItemRow.css';

import type { FolderListDensity } from '../../../lib/platform/folderListViewLook';

import { useFolderListCardImage } from './folderListCardImage';
import type { FolderListEntryProps } from './folderListEntry';
import { FolderListImageSlot } from './FolderListImage';
import { FolderListLineRow } from './FolderListLinePieces';
import { FolderListPickBox } from './FolderListPickBox';

const ROW_PADDING: Record<FolderListDensity, string> = {
  compact: 'py-2.5',
  normal: 'py-4',
  relaxed: 'py-5'
};
const ROW_GAP: Record<FolderListDensity, string> = {
  compact: 'gap-1',
  normal: 'gap-2',
  relaxed: 'gap-3'
};

const CHECKBOX_TOP: Record<FolderListDensity, string> = {
  compact: 'top-[16px]',
  normal: 'top-[22px]',
  relaxed: 'top-[26px]'
};

export function FolderListRow(props: FolderListEntryProps) {
  const { look, node } = props;
  const image = useFolderListCardImage(node.id);
  const left = look.imageSide === 'left';
  const picture = look.imageShown ? (
    <FolderListImageSlot
      className="w-[78px] shrink-0 self-start"
      fit={look.imageFit}
      nodeId={node.id}
      onReject={image.reject}
      ratio={look.imageRatio}
      reserveSpace={look.imageReserveSpace}
      source={image.source}
    />
  ) : null;
  return (
    <li className="folder-list-text-row group/item relative box-border list-none" data-highlighted={props.highlighted ? 'true' : undefined}>
      <FolderListPickBox className={`-left-[26px] ${CHECKBOX_TOP[look.density]}`} {...props} />
      <button
        aria-label={`Open ${props.title}`}
        className={`relative isolate -mx-3 flex w-[calc(100%+1.5rem)] gap-4 rounded-md px-3 text-left before:pointer-events-none before:absolute before:inset-0 before:-z-local-raised before:rounded-md before:transition-colors ${ROW_PADDING[look.density]} ${
          props.dimmed ? 'opacity-60 hover:opacity-90' : ''
        } ${
          props.highlighted
            ? 'before:bg-[rgb(var(--role-ink-rgb)/0.06)]'
            : 'hover:before:bg-[color-mix(in_srgb,var(--app-control-bg-hover-color)_75%,transparent)]'
        }`}
        data-node-bulk-selected={props.bulkSelected ? 'true' : undefined}
        onClick={props.onClick}
        type="button"
      >
        {left ? picture : null}
        <span className={`flex min-w-0 flex-1 flex-col ${ROW_GAP[look.density]}`}>
          {props.lines.map((line, index) => (
            line.kind === 'image' ? null : <FolderListLineRow compact={false} key={index} line={line} nodeId={node.id} />
          ))}
        </span>
        {left ? null : picture}
      </button>
    </li>
  );
}

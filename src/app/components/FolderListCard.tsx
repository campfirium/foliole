import type { FolderListDensity } from '../../../lib/platform/folderListViewLook';

import { useFolderListCardImage } from './folderListCardImage';
import type { FolderListEntryProps } from './folderListEntry';
import { FolderListImageSlot } from './FolderListImage';
import { FolderListLineRow } from './FolderListLinePieces';

const CARD_GAP: Record<FolderListDensity, string> = {
  compact: 'gap-1 py-2.5',
  normal: 'gap-1.5 py-3.5',
  relaxed: 'gap-2 py-4'
};

export function FolderListCard(props: FolderListEntryProps) {
  const { look, node } = props;
  const image = useFolderListCardImage(node.id);
  return (
    <li
      className="group/item relative flex min-w-0 list-none"
      data-folder-list-item-id={node.id}
      data-highlighted={props.highlighted ? 'true' : undefined}
      data-node-bulk-selected={props.bulkSelected || props.picked ? 'true' : undefined}
    >
      <div
        className={`relative isolate flex w-full min-w-0 cursor-default flex-col justify-start border-t border-[var(--role-content-line)] px-1 text-left before:pointer-events-none before:absolute before:inset-x-[-8px] before:inset-y-1 before:-z-local-raised before:rounded-sm before:transition-colors ${CARD_GAP[look.density]} ${
          props.dimmed ? 'opacity-60 hover:opacity-90' : ''
        } ${
          props.highlighted
            ? 'before:bg-[rgb(var(--role-accent-rgb)/0.11)]'
            : 'hover:before:bg-[color-mix(in_srgb,var(--app-control-bg-hover-color)_75%,transparent)]'
        }`}
        onClick={props.onSelect}
        onContextMenu={props.onContextMenu}
        onDoubleClick={props.onOpen}
      >
        {props.lines.map((line, index) => {
          if (line.kind === 'image') {
            return (
              <FolderListImageSlot
                className="mb-1 mt-0.5 w-full"
                fit={look.imageFit}
                key="image"
                nodeId={node.id}
                onReject={image.reject}
                ratio={look.imageRatio}
                reserveSpace={look.imageReserveSpace}
                source={image.source}
              />
            );
          }
          return <FolderListLineRow compact key={index} line={line} nodeId={node.id} onOpenTitle={props.onOpen} />;
        })}
      </div>
    </li>
  );
}

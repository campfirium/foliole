import type { FolderListDensity } from '../../../lib/platform/folderListViewLook';

import { useFolderListCardImage } from './folderListCardImage';
import type { FolderListEntryProps } from './folderListEntry';
import { FolderListImageSlot } from './FolderListImage';
import { FolderListLineRow } from './FolderListLinePieces';
import { FolderListPickBox } from './FolderListPickBox';

const CARD_GAP: Record<FolderListDensity, string> = {
  compact: 'gap-1 py-2.5',
  normal: 'gap-1.5 py-3.5',
  relaxed: 'gap-2 py-4'
};

export function FolderListCard(props: FolderListEntryProps) {
  const { look, node } = props;
  const image = useFolderListCardImage(node.id);
  return (
    <li className="group/item relative flex min-w-0 list-none">
      <FolderListPickBox className="left-[-3px] top-[21px]" {...props} />
      <button
        aria-label={`Open ${props.title}`}
        className={`flex w-full min-w-0 flex-col justify-start rounded-xl px-2 text-left transition-colors ${CARD_GAP[look.density]} ${
          props.dimmed ? 'opacity-60 hover:opacity-90' : ''
        } ${
          props.highlighted
            ? 'bg-[rgb(var(--role-ink-rgb)/0.06)]'
            : 'hover:bg-[color-mix(in_srgb,var(--app-control-bg-hover-color)_75%,transparent)]'
        }`}
        data-node-bulk-selected={props.bulkSelected ? 'true' : undefined}
        onClick={props.onClick}
        type="button"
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
          return <FolderListLineRow compact key={index} line={line} nodeId={node.id} />;
        })}
      </button>
    </li>
  );
}

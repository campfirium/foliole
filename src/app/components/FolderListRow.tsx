import './FolderListItemRow.css';

import { TruncatedTextTooltip } from '../../shared/ui';

import { useFolderListCardImage } from './folderListCardImage';
import type { FolderListEntryProps } from './folderListEntry';
import { FolderListImage } from './FolderListImage';
import { FolderListPickBox } from './FolderListPickBox';

export function FolderListRow(props: FolderListEntryProps) {
  const { look, node } = props;
  const image = useFolderListCardImage(node.id);
  const left = look.imageSide === 'left';
  const picture = image.source ? (
    <FolderListImage
      className="w-[72px] shrink-0 self-start rounded" nodeId={node.id} onReject={image.reject}
      ratio={look.imageRatio} source={image.source}
    />
  ) : null;
  return (
    <li className="folder-list-text-row relative box-border list-none" data-highlighted={props.highlighted ? 'true' : undefined}>
      <FolderListPickBox className="-left-[17px] top-[21px]" {...props} />
      <button
        aria-label={`Open ${props.title}`}
        className={`relative isolate -mx-5 flex w-[calc(100%+2.5rem)] gap-4 px-5 py-3.5 text-left before:pointer-events-none before:absolute before:inset-x-0.5 before:inset-y-0 before:-z-local-raised before:transition-colors ${
          props.highlighted
            ? 'before:bg-[rgb(var(--role-ink-rgb)/0.06)]'
            : 'hover:before:bg-[color-mix(in_srgb,var(--app-control-bg-hover-color)_75%,transparent)]'
        }`}
        data-node-bulk-selected={props.bulkSelected ? 'true' : undefined}
        onClick={props.onClick}
        type="button"
      >
        {look.imageShown && left ? picture ?? <span aria-hidden="true" className="w-[72px] shrink-0" /> : null}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          {props.lines.map((line, index) => line.kind === 'image' ? null : <RowLine key={index} line={line} nodeId={node.id} />)}
        </span>
        {look.imageShown && !left ? picture : null}
      </button>
    </li>
  );
}

function RowLine({ line, nodeId }: {
  line: Exclude<FolderListEntryProps['lines'][number], { kind: 'image' }>; nodeId: string;
}) {
  if (line.kind === 'title') {
    return (
      <span className="flex items-baseline justify-between gap-4">
        <TruncatedTextTooltip
          className="block min-w-0 flex-1 truncate text-[17px] font-normal leading-7 text-foreground"
          data-testid={`folder-list-title-${nodeId}`} text={line.text}
        >
          {line.text}
        </TruncatedTextTooltip>
        {line.rest ? (
          <span className="max-w-[50%] shrink-0 truncate text-[13px] leading-5 text-foreground/56" data-testid={`folder-list-date-${nodeId}`}>
            {line.rest}
          </span>
        ) : null}
      </span>
    );
  }
  return line.kind === 'opening' ? (
    <span className="line-clamp-2 break-words text-[15px] leading-[26px] text-foreground/74" data-testid={`folder-list-excerpt-${nodeId}`}>
      {line.text}
    </span>
  ) : (
    <span className="block min-w-0 truncate text-[13px] leading-5 text-foreground/56" data-testid={`folder-list-meta-${nodeId}`}>
      {line.text}
    </span>
  );
}

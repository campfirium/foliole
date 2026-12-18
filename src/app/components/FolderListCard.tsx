import { TruncatedTextTooltip } from '../../shared/ui';

import { useFolderListCardImage } from './folderListCardImage';
import type { FolderListEntryProps } from './folderListEntry';
import { FolderListImage } from './FolderListImage';
import { FolderListPickBox } from './FolderListPickBox';

export function FolderListCard(props: FolderListEntryProps) {
  const { look, node } = props;
  const image = useFolderListCardImage(node.id);
  return (
    <li className="relative flex min-w-0 list-none">
      <FolderListPickBox className="left-[-3px] top-[21px]" {...props} />
      <button
        aria-label={`Open ${props.title}`}
        className={`flex w-full min-w-0 flex-col justify-start gap-1 rounded-xl px-2 py-4 text-left transition-colors ${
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
            return image.source ? (
              <FolderListImage
                className="mb-1.5 mt-0.5 block w-full rounded object-top" key="image" nodeId={node.id}
                onReject={image.reject} ratio={look.imageRatio} source={image.source}
              />
            ) : null;
          }
          return <CardLine hasImage={Boolean(image.source)} key={index} line={line} nodeId={node.id} />;
        })}
      </button>
    </li>
  );
}

function CardLine({ hasImage, line, nodeId }: {
  hasImage: boolean; line: Exclude<FolderListEntryProps['lines'][number], { kind: 'image' }>; nodeId: string;
}) {
  if (line.kind === 'title') {
    return (
      <>
        <TruncatedTextTooltip
          className="line-clamp-2 break-words text-[15px] leading-[22px] text-foreground"
          data-testid={`folder-list-title-${nodeId}`} text={line.text}
        >
          {line.text}
        </TruncatedTextTooltip>
        {line.rest ? <span className="block truncate text-[13px] leading-5 text-foreground/56">{line.rest}</span> : null}
      </>
    );
  }
  if (line.kind === 'opening') {
    return (
      <span
        className={`break-words text-[13px] leading-[21px] text-foreground/74 ${hasImage ? 'line-clamp-3' : 'line-clamp-[8]'}`}
        data-testid={`folder-list-excerpt-${nodeId}`}
      >
        {line.text}
      </span>
    );
  }
  return (
    <span className="block truncate text-[13px] leading-5 text-foreground/56" data-testid={`folder-list-meta-${nodeId}`}>
      {line.text}
    </span>
  );
}

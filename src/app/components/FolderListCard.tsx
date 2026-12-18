import type { MouseEvent as ReactMouseEvent } from 'react';

import { TruncatedTextTooltip } from '../../shared/ui';

import { isIconSized, retryStoredImage, useFolderListCardImage } from './folderListCardImage';

interface FolderListCardProps {
  active?: boolean | undefined;
  ariaLabel: string;
  author?: string | null;
  isBulkSelectionActive?: boolean;
  nodeId: string;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  summary: string;
  title: string;
}

export function FolderListCard(props: FolderListCardProps) {
  const image = useFolderListCardImage(props.nodeId);
  const highlighted = props.active || props.isBulkSelectionActive;
  return (
    <li className="flex min-w-0 list-none">
      <button
        aria-label={props.ariaLabel}
        className={`flex w-full min-w-0 flex-col justify-start gap-1 rounded-xl px-2 py-4 text-left transition-colors ${
          highlighted
            ? 'bg-[rgb(var(--role-ink-rgb)/0.06)]'
            : 'hover:bg-[color-mix(in_srgb,var(--app-control-bg-hover-color)_75%,transparent)]'
        }`}
        data-node-bulk-selected={props.isBulkSelectionActive ? 'true' : undefined}
        onClick={props.onClick}
        type="button"
      >
        {image.source ? (
          <CardImage key={image.source} nodeId={props.nodeId} onReject={image.reject} source={image.source} />
        ) : null}
        <TruncatedTextTooltip
          className="line-clamp-2 break-words text-[15px] leading-[22px] text-foreground"
          data-testid={`folder-list-title-${props.nodeId}`}
          text={props.title}
        >
          {props.title}
        </TruncatedTextTooltip>
        {props.author ? (
          <span className="block truncate text-[13px] leading-5 text-foreground/56" data-testid={`folder-list-meta-${props.nodeId}`}>
            {props.author}
          </span>
        ) : null}
        {props.summary ? (
          <span
            className={`break-words text-[13px] leading-[21px] text-foreground/74 ${image.source ? 'line-clamp-3' : 'line-clamp-[8]'}`}
            data-testid={`folder-list-excerpt-${props.nodeId}`}
          >
            {props.summary}
          </span>
        ) : null}
      </button>
    </li>
  );
}

function CardImage({ nodeId, onReject, source }: { nodeId: string; onReject: () => void; source: string }) {
  return (
    <img
      alt=""
      className="mb-1.5 mt-0.5 block w-full rounded object-cover object-top"
      crossOrigin={source.startsWith('foliole-asset://') ? 'anonymous' : undefined}
      data-testid={`folder-list-image-${nodeId}`}
      decoding="async"
      draggable={false}
      loading="lazy"
      onError={(event) => {
        if (!retryStoredImage(event.currentTarget, source)) onReject();
      }}
      onLoad={(event) => {
        if (isIconSized(event.currentTarget.naturalWidth)) onReject();
      }}
      referrerPolicy="no-referrer"
      src={source}
    />
  );
}

import { useMemo, type ReactNode } from 'react';

import type { FolderListImageFit, FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import { createFolderListImageLoader } from '../../shared/platform/external/folderListImageRepository';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { FolderListImageContext, isIconSized, retryStoredImage } from './folderListCardImage';
import { FolderListImagePlaceholderIcon } from './FolderListViewIcons';

/** Gives the rows of one list a shared image loader; a list without images loads nothing. */
export function FolderListImageScope({ children, look }: {
  children: ReactNode; look: Pick<FolderListViewLook, 'imageShown' | 'imageSource'>;
}) {
  const libraryScope = useWorkspaceStore((state) => state.libraryScope);
  const { imageShown, imageSource } = look;
  const loader = useMemo(() => imageShown ? createFolderListImageLoader({
    getNodesById: () => useWorkspaceStore.getState().nodesById, libraryScope, source: imageSource
  }) : null, [imageShown, imageSource, libraryScope]);
  return <FolderListImageContext.Provider value={loader}>{children}</FolderListImageContext.Provider>;
}

/**
 * Uniform image slot: keeps a consistent aspect ratio across every row/card so titles stay aligned.
 * In `contain` mode the full original aspect ratio is preserved and top-aligned inside the slot; in `cover` mode it fills.
 */
export function FolderListImageSlot({ className, fit, nodeId, onReject, ratio, reserveSpace, source }: {
  className: string;
  fit: FolderListImageFit;
  nodeId: string;
  onReject: () => void;
  ratio: [number, number];
  reserveSpace: boolean;
  source: string | null;
}) {
  const style = { aspectRatio: `${ratio[0]} / ${ratio[1]}` };
  if (!source) {
    if (!reserveSpace) return null;
    return (
      <span
        aria-hidden="true"
        className={`flex items-center justify-center overflow-hidden rounded-md border border-dashed border-[var(--role-content-line)] bg-[rgb(var(--role-ink-rgb)/0.03)] text-foreground/28 ${className}`}
        data-testid={`folder-list-image-placeholder-${nodeId}`}
        style={style}
      >
        <FolderListImagePlaceholderIcon />
      </span>
    );
  }
  const isCover = fit === 'cover';
  return (
    <span
      className={`flex overflow-hidden rounded-md bg-[rgb(var(--role-ink-rgb)/0.035)] ${isCover ? 'items-stretch' : 'items-start justify-center'} ${className}`}
      style={style}
    >
      <img
        alt=""
        className={isCover ? 'h-full w-full object-cover' : 'max-h-full max-w-full rounded-[4px] object-contain'}
        crossOrigin={source.startsWith('foliole-asset://') ? 'anonymous' : undefined}
        data-testid={`folder-list-image-${nodeId}`}
        decoding="async"
        draggable={false}
        key={source}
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
    </span>
  );
}

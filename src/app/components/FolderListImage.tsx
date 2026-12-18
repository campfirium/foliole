import { useMemo, type ReactNode } from 'react';

import type { FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import { createFolderListImageLoader } from '../../shared/platform/external/folderListImageRepository';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { FolderListImageContext, isIconSized, retryStoredImage } from './folderListCardImage';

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

export function FolderListImage({ className, nodeId, onReject, ratio, source }: {
  className: string;
  nodeId: string;
  onReject: () => void;
  ratio: FolderListViewLook['imageRatio'];
  source: string;
}) {
  return (
    <img
      alt=""
      className={`object-cover ${className}`}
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
      style={ratio ? { aspectRatio: `${ratio[0]} / ${ratio[1]}` } : undefined}
    />
  );
}

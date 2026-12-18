import { createContext, useContext, useEffect, useState } from 'react';

import type { FolderListImageLoader } from '../../shared/platform/external/folderListImageRepository';

export const FolderListImageContext = createContext<FolderListImageLoader | null>(null);

const MIN_IMAGE_WIDTH_PX = 96;
const LOCAL_RETRY_DELAY_MS = 250;

export function isIconSized(naturalWidth: number) {
  return naturalWidth > 0 && naturalWidth < MIN_IMAGE_WIDTH_PX;
}

/** A stored attachment can be briefly unavailable right after startup, so it gets one more try. */
export function retryStoredImage(image: HTMLImageElement, source: string) {
  if (!source.startsWith('foliole-asset://') || image.dataset.retried) return false;
  image.dataset.retried = 'true';
  setTimeout(() => {
    const url = new URL(source);
    url.searchParams.set('retry', '1');
    if (image.isConnected) image.src = url.toString();
  }, LOCAL_RETRY_DELAY_MS);
  return true;
}

export function useFolderListCardImage(nodeId: string) {
  const loader = useContext(FolderListImageContext);
  const [source, setSource] = useState(() => loader?.peek(nodeId) ?? null);
  useEffect(() => {
    let active = true;
    void loader?.load(nodeId).then((next) => {
      if (active) setSource(next);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [loader, nodeId]);
  return {
    reject: () => {
      loader?.reject(nodeId);
      setSource(null);
    },
    source
  };
}

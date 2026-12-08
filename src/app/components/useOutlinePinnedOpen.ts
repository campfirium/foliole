import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';

import {
  type DocumentOutlineRequest,
  setDocumentOutlinePinnedOpen,
  subscribeDocumentOutlineRequests
} from './documentOutlineRequests';

/**
 * Keyboard-opened outline: it ignores pointer movement and closes only when reading resumes
 * (item jump, a click elsewhere, a dismiss request, or another toggle).
 */
export function useOutlinePinnedOpen(props: {
  closeOutline: () => void;
  isOpen: boolean;
  layerRef: RefObject<HTMLDivElement | null>;
  openOutline: () => void;
}) {
  const [isPinned, setIsPinned] = useState(false);
  const pinnedRef = useRef(false);

  const unpin = () => {
    pinnedRef.current = false;
    setIsPinned(false);
    props.closeOutline();
  };

  const handleRequest = useEffectEvent((request: DocumentOutlineRequest) => {
    if (pinnedRef.current) {
      unpin();
      return;
    }
    if (request === 'dismiss') return;
    pinnedRef.current = true;
    setIsPinned(true);
    if (!props.isOpen) props.openOutline();
  });

  const handlePointerDown = useEffectEvent((event: PointerEvent) => {
    const target = event.target instanceof Node ? event.target : null;
    if (target && props.layerRef.current?.contains(target)) return;
    unpin();
  });

  useEffect(() => subscribeDocumentOutlineRequests(handleRequest), []);

  const isPinnedOpen = isPinned && props.isOpen;
  useEffect(() => {
    setDocumentOutlinePinnedOpen(isPinnedOpen);
    return () => setDocumentOutlinePinnedOpen(false);
  }, [isPinnedOpen]);

  useEffect(() => {
    if (!isPinned) return;
    const listener = (event: PointerEvent) => handlePointerDown(event);
    window.addEventListener('pointerdown', listener, true);
    return () => window.removeEventListener('pointerdown', listener, true);
  }, [isPinned]);

  const onItemSelected = () => {
    if (pinnedRef.current) unpin();
  };

  return { isPinned, onItemSelected };
}

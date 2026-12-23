import { useLayoutEffect, type RefObject } from 'react';

import {
  hasTreeItem,
  scrollActiveTreeItemIntoView,
  scrollTreeItemToNearbyVisibleRow,
  scrollTreeItemToSecondVisibleRow
} from './nodeListAutoScroll';

export type NodeTreeActiveItemScrollPlacement = 'comfort' | 'second-visible-row' | 'near-visible-row';

// A virtual list renders no rows while hidden and needs a few frames to bring them back.
const MAX_FRAMES_FOR_ROWS = 10;

// Reading mode hides the list without unmounting it, and a hidden list has no layout to scroll.
function scrollWhenShown(container: HTMLElement | null, nodeId: string, scrollTarget: () => void) {
  if (!container || container.clientHeight > 0 || typeof ResizeObserver === 'undefined') {
    return () => undefined;
  }
  let frame = 0;
  const scrollOnceRendered = (framesLeft: number) => {
    if (!hasTreeItem(container, nodeId) && framesLeft > 0) {
      frame = window.requestAnimationFrame(() => scrollOnceRendered(framesLeft - 1));
      return;
    }
    scrollTarget();
    frame = window.requestAnimationFrame(scrollTarget);
  };
  const observer = new ResizeObserver(() => {
    if (container.clientHeight === 0) {
      return;
    }
    observer.disconnect();
    scrollOnceRendered(MAX_FRAMES_FOR_ROWS);
  });
  observer.observe(container);
  return () => {
    observer.disconnect();
    window.cancelAnimationFrame(frame);
  };
}

export function useNodeTreeActiveItemScroll(args: {
  activeNodeId: string | null;
  disabled?: boolean;
  placement?: NodeTreeActiveItemScrollPlacement;
  scrollContainerRef: RefObject<HTMLElement | null>;
  scopeKey?: unknown;
}) {
  useLayoutEffect(() => {
    const { activeNodeId } = args;
    if (!activeNodeId || args.disabled) {
      return;
    }
    const scrollTarget = () => {
      if (args.placement === 'second-visible-row') {
        scrollTreeItemToSecondVisibleRow(args.scrollContainerRef.current, activeNodeId);
        return;
      }
      if (args.placement === 'near-visible-row') {
        scrollTreeItemToNearbyVisibleRow(args.scrollContainerRef.current, activeNodeId);
        return;
      }
      scrollActiveTreeItemIntoView(args.scrollContainerRef.current, activeNodeId);
    };
    scrollTarget();
    let stopWaiting: () => void = () => undefined;
    const frame = window.requestAnimationFrame(() => {
      scrollTarget();
      stopWaiting = scrollWhenShown(args.scrollContainerRef.current, activeNodeId, scrollTarget);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      stopWaiting();
    };
  }, [args.activeNodeId, args.disabled, args.placement, args.scopeKey, args.scrollContainerRef]);
}

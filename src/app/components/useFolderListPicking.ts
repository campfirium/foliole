import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { useDismissibleSurface } from '../../shared/ui/useDismissibleSurface';

const NOTHING: ReadonlySet<string> = new Set();

function isEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
}

function applySelection(
  current: ReadonlySet<string>,
  nodes: readonly Node[],
  anchorId: string | null,
  nodeId: string,
  options: { additive?: boolean; range?: boolean }
) {
  const from = options.range ? nodes.findIndex((node) => node.id === anchorId) : -1;
  const to = nodes.findIndex((node) => node.id === nodeId);
  if (from >= 0 && to >= 0) {
    const next = options.additive ? new Set(current) : new Set<string>();
    for (const node of nodes.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(node.id);
    return next;
  }
  if (options.additive) {
    const next = new Set(current);
    if (!next.delete(nodeId)) next.add(nodeId);
    return next;
  }
  if (current.size === 1 && current.has(nodeId)) return NOTHING;
  return new Set([nodeId]);
}

function useSelectAllShortcut(disabled: boolean, count: number, pickAll: () => void) {
  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'a') return;
      if (isEditableTarget(event.target) || count === 0) return;
      event.preventDefault();
      pickAll();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [count, disabled, pickAll]);
}

/** Native desktop multi-selection: click, Cmd/Ctrl-click, Shift-range, marquee replace, Cmd/Ctrl+A, and Escape. */
export function useFolderListPicking(nodes: readonly Node[], disabled = false) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(NOTHING);
  const anchor = useRef<string | null>(null);
  const pickedIds = useMemo(() => nodes.filter((node) => picked.has(node.id)).map((node) => node.id), [nodes, picked]);
  const allPicked = nodes.length > 0 && pickedIds.length === nodes.length;
  const somePicked = pickedIds.length > 0 && pickedIds.length < nodes.length;
  const clear = useCallback(() => {
    anchor.current = null;
    setPicked(NOTHING);
  }, []);
  const pickAll = useCallback(() => setPicked(new Set(nodes.map((node) => node.id))), [nodes]);
  const replace = useCallback((ids: Iterable<string>) => setPicked(new Set(ids)), []);
  const ensurePicked = useCallback((nodeId: string) => {
    anchor.current = nodeId;
    setPicked((current) => (current.has(nodeId) ? current : new Set([nodeId])));
  }, []);
  const select = useCallback((nodeId: string, options: { additive?: boolean; range?: boolean } = {}) => {
    const anchorId = anchor.current;
    anchor.current = nodeId;
    setPicked((current) => applySelection(current, nodes, anchorId, nodeId, options));
  }, [nodes]);

  useDismissibleSurface({ enabled: !disabled && pickedIds.length > 0, onDismiss: clear });
  useSelectAllShortcut(disabled, nodes.length, pickAll);

  return {
    allPicked, clear, ensurePicked,
    isPicked: (nodeId: string) => picked.has(nodeId),
    isPicking: pickedIds.length > 0,
    pick: (nodeId: string, range: boolean) => select(nodeId, { additive: true, range }),
    pickAll, pickedIds, replace, select, somePicked,
    toggleAll: () => { if (allPicked) clear(); else pickAll(); }
  };
}
export type FolderListPicking = ReturnType<typeof useFolderListPicking>;

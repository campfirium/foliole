import { useCallback, useMemo, useRef, useState } from 'react';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { useDismissibleSurface } from '../../shared/ui/useDismissibleSurface';

const NOTHING: ReadonlySet<string> = new Set();

/** Always-ready multi-selection over listed nodes. Escape clears the active selection cleanly. */
export function useFolderListPicking(nodes: readonly Node[]) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(NOTHING);
  const anchor = useRef<string | null>(null);
  const pickedIds = useMemo(() => nodes.filter((node) => picked.has(node.id)).map((node) => node.id), [nodes, picked]);
  const allPicked = nodes.length > 0 && pickedIds.length === nodes.length;
  const somePicked = pickedIds.length > 0 && pickedIds.length < nodes.length;
  const clear = useCallback(() => {
    anchor.current = null;
    setPicked(NOTHING);
  }, []);
  const pickAll = useCallback(() => {
    setPicked(new Set(nodes.map((node) => node.id)));
  }, [nodes]);

  useDismissibleSurface({ enabled: pickedIds.length > 0, onDismiss: clear });

  return {
    allPicked,
    clear,
    isPicked: (nodeId: string) => picked.has(nodeId),
    isPicking: pickedIds.length > 0,
    pick: (nodeId: string, range: boolean) => {
      const from = range ? nodes.findIndex((node) => node.id === anchor.current) : -1;
      const to = nodes.findIndex((node) => node.id === nodeId);
      anchor.current = nodeId;
      setPicked((current) => {
        const next = new Set(current);
        if (from >= 0 && to >= 0) {
          for (const node of nodes.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(node.id);
        } else if (!next.delete(nodeId)) next.add(nodeId);
        return next;
      });
    },
    pickAll,
    pickedIds,
    somePicked,
    toggleAll: () => {
      if (allPicked) clear();
      else pickAll();
    }
  };
}
export type FolderListPicking = ReturnType<typeof useFolderListPicking>;

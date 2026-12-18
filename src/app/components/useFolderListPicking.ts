import { useMemo, useRef, useState } from 'react';

import type { Node } from '../../features/nodes/model/nodeTypes';

const NOTHING: ReadonlySet<string> = new Set();

/** Which listed nodes are picked. Nodes a filter or a finished action took off the list no longer count. */
export function useFolderListPicking(nodes: readonly Node[]) {
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const anchor = useRef<string | null>(null);
  const pickedIds = useMemo(() => nodes.filter((node) => picked?.has(node.id)).map((node) => node.id), [nodes, picked]);
  return {
    clear: () => setPicked(NOTHING),
    isPicked: (nodeId: string) => picked?.has(nodeId) ?? false,
    isPicking: picked !== null,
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
    pickAll: () => setPicked(new Set(nodes.map((node) => node.id))),
    pickedIds,
    toggle: () => {
      anchor.current = null;
      setPicked((current) => current ? null : NOTHING);
    }
  };
}
export type FolderListPicking = ReturnType<typeof useFolderListPicking>;

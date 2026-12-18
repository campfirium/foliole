import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { createFolderListImageLoader } from '../../shared/platform/desktop/folderListImageRepository';
import { VirtualListSurface } from '../../shared/ui';
import { DOCUMENT_WIDTH_DEFAULT, useWorkspaceStore } from '../../store/workspaceStore';

import { FolderListImageContext } from './folderListCardImage';
import { DEFAULT_FOLDER_LIST_CARDS_PER_ROW, groupIntoRows, resolveCardsPerRow } from './folderListCardsModel';
import { useFolderListPosition } from './FolderListPosition';

const ESTIMATED_ROW_HEIGHT_PX = 360;
const VIRTUAL_ROW_THRESHOLD = 12;
const getRowKey = (row: Node[]) => row[0]!.id;
const estimateSize = () => ESTIMATED_ROW_HEIGHT_PX;

function useCardsPerRow(rootRef: RefObject<HTMLDivElement | null>, chosen: number) {
  const [perRow, setPerRow] = useState(chosen);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const fullWidth = Number.parseFloat(getComputedStyle(root).getPropertyValue('--document-max-width'));
      setPerRow(resolveCardsPerRow(root.clientWidth, fullWidth || DOCUMENT_WIDTH_DEFAULT, chosen));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [chosen, rootRef]);
  return perRow;
}

export function FolderListCards({ nodes, onRenderItem, scrollElementRef, searchQuery }: {
  nodes: Node[];
  onRenderItem: (node: Node) => ReactNode;
  scrollElementRef: RefObject<HTMLDivElement | null>;
  searchQuery: string;
}) {
  const t = useTranslation();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const perRow = useCardsPerRow(rootRef, DEFAULT_FOLDER_LIST_CARDS_PER_ROW);
  const rows = useMemo(() => groupIntoRows(nodes, perRow), [nodes, perRow]);
  const position = useFolderListPosition(searchQuery, 'cards');
  const libraryScope = useWorkspaceStore((state) => state.libraryScope);
  const imageLoader = useMemo(() => createFolderListImageLoader({
    getNodesById: () => useWorkspaceStore.getState().nodesById, libraryScope
  }), [libraryScope]);

  return (
    <FolderListImageContext.Provider value={imageLoader}>
      <div aria-label={t('desktop.workspace.folderContents')} className="pt-2" ref={rootRef} role="list">
        <VirtualListSurface
          accountForOffset
          estimateSize={estimateSize}
          getItemKey={getRowKey}
          items={rows}
          measureItems
          overscan={2}
          {...(position ? { position } : {})}
          renderItem={(row) => (
            <div
              className="-mx-2 grid gap-x-6"
              data-testid="folder-list-card-row"
              key={getRowKey(row)}
              style={{ gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))` }}
            >
              {row.map((node) => onRenderItem(node))}
            </div>
          )}
          scrollElementRef={scrollElementRef}
          threshold={VIRTUAL_ROW_THRESHOLD}
        />
      </div>
    </FolderListImageContext.Provider>
  );
}

import { Fragment, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { VirtualListSurface } from '../../shared/ui';
import { DOCUMENT_WIDTH_DEFAULT } from '../../store/workspaceLayoutDomain';

import { groupIntoRows, resolveCardsPerRow } from './folderListCardsModel';
import { useFolderListPosition } from './FolderListPosition';

const ESTIMATED_ROW_HEIGHT_PX = 360;
const VIRTUAL_ROW_THRESHOLD = 12;
/** A row's first cell is empty when the card being edited takes it. */
const getRowKey = (row: (Node | null)[]) => row[0]?.id ?? 'template';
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

export function FolderListCards({ cardsPerRow, nodes, renderItem, scrollElementRef, searchQuery, template }: {
  cardsPerRow: number;
  nodes: Node[];
  renderItem: (node: Node) => ReactNode;
  scrollElementRef: RefObject<HTMLDivElement | null>;
  searchQuery: string;
  /** Takes the first card's place while the view is edited. */
  template: ReactNode;
}) {
  const t = useTranslation();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const perRow = useCardsPerRow(rootRef, cardsPerRow);
  const isEditing = Boolean(template);
  const rows = useMemo(() => groupIntoRows(isEditing ? [null, ...nodes] : nodes, perRow), [isEditing, nodes, perRow]);
  const position = useFolderListPosition(searchQuery, 'cards');

  return (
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
            {row.map((node) => node
              ? <Fragment key={node.id}>{renderItem(node)}</Fragment>
              : <div className="min-w-0 px-2 py-4" key="template" role="listitem">{template}</div>)}
          </div>
        )}
        scrollElementRef={scrollElementRef}
        threshold={VIRTUAL_ROW_THRESHOLD}
      />
    </div>
  );
}

import type { ReactNode, RefObject } from 'react';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { VirtualListSurface } from '../../shared/ui';

import { useFolderListPosition } from './FolderListPosition';

const getItemKey = (node: Node) => node.id;
const estimateSize = () => 140;

/** The list layout of a view. A row is as high as the lines it has something to show for. */
export function FolderListRows({ nodes, renderItem, scrollElementRef, searchQuery }: {
  nodes: Node[];
  renderItem: (node: Node) => ReactNode;
  scrollElementRef: RefObject<HTMLDivElement | null>;
  searchQuery: string;
}) {
  const t = useTranslation();
  const position = useFolderListPosition(searchQuery);
  return (
    <div aria-label={t('desktop.workspace.folderContents')} role="list">
      <VirtualListSurface
        accountForOffset
        estimateSize={estimateSize}
        getItemKey={getItemKey}
        items={nodes}
        measureItems
        {...(position ? { position } : {})}
        renderItem={renderItem}
        scrollElementRef={scrollElementRef}
        threshold={100}
      />
    </div>
  );
}

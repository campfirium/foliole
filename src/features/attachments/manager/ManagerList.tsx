import { useRef, type ReactNode } from 'react';

import { VirtualListSurface } from '../../../shared/ui';

/** Every manager row is one line of fixed height, so a long library only mounts the rows in view. */
export const MANAGER_ROW_HEIGHT = 41;

export function ManagerList<TItem>(props: {
  empty: ReactNode;
  getKey: (item: TItem) => string;
  items: readonly TItem[];
  renderRow: (item: TItem) => ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto" ref={scrollRef} role="list">
      {props.items.length ? (
        <VirtualListSurface autoScroll={false} estimateSize={() => MANAGER_ROW_HEIGHT} getItemKey={props.getKey} items={props.items}
          renderItem={(item) => props.renderRow(item)} scrollElementRef={scrollRef} />
      ) : props.empty}
    </div>
  );
}

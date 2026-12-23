import { measureElement, type Virtualizer } from '@tanstack/react-virtual';

/**
 * A list hidden without unmounting reports every row as 0px. Keeping the last known height
 * lets the list come back with the same layout instead of growing row by row.
 */
export function measureVirtualListRow(
  element: Element,
  entry: ResizeObserverEntry | undefined,
  virtualizer: Virtualizer<HTMLElement, Element>
) {
  const size = measureElement(element, entry, virtualizer);
  if (size > 0 || element.getClientRects().length > 0) {
    return size;
  }
  const index = virtualizer.indexFromElement(element);
  return virtualizer.itemSizeCache.get(virtualizer.options.getItemKey(index)) ?? virtualizer.options.estimateSize(index);
}

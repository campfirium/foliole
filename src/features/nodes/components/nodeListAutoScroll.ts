function findTreeItemInContainer(container: HTMLElement, nodeId: string) {
  return Array.from(container.querySelectorAll<HTMLElement>('[role="treeitem"][data-node-id]'))
    .find((treeItem) => treeItem.dataset.nodeId === nodeId) ?? null;
}

export function hasTreeItem(container: HTMLElement, nodeId: string) {
  return findTreeItemInContainer(container, nodeId) !== null;
}

function hasMeasuredRect(rect: DOMRect) {
  return rect.top !== 0 || rect.bottom !== 0 || rect.height !== 0;
}

function resolveTreeItemPosition(container: HTMLElement, treeItem: HTMLElement) {
  const containerRect = container.getBoundingClientRect();
  const itemRect = treeItem.getBoundingClientRect();
  if (hasMeasuredRect(containerRect) || hasMeasuredRect(itemRect)) {
    const top = container.scrollTop + itemRect.top - containerRect.top;
    return {
      bottom: top + (itemRect.height || treeItem.offsetHeight),
      top
    };
  }
  return {
    bottom: treeItem.offsetTop + treeItem.offsetHeight,
    top: treeItem.offsetTop
  };
}

export function scrollActiveTreeItemIntoView(container: HTMLElement | null, nodeId: string | null) {
  if (!container || !nodeId) {
    return;
  }
  const treeItem = findTreeItemInContainer(container, nodeId);
  if (!treeItem) {
    return;
  }
  const viewportTop = container.scrollTop;
  const viewportBottom = viewportTop + container.clientHeight;
  const { bottom: itemBottom, top: itemTop } = resolveTreeItemPosition(container, treeItem);
  if (itemBottom > viewportTop && itemTop < viewportBottom) {
    return;
  }
  const targetTop = itemTop - container.clientHeight * COMFORT_SCROLL_ANCHOR_RATIO;
  const maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);
  container.scrollTop = Math.max(0, Math.min(targetTop, maxScrollTop));
}

export function scrollTreeItemToSecondVisibleRow(container: HTMLElement | null, nodeId: string | null) {
  scrollTreeItemToVisibleRowOffset(container, nodeId, 1);
}

export function scrollTreeItemToNearbyVisibleRow(container: HTMLElement | null, nodeId: string | null) {
  scrollTreeItemToVisibleRowOffset(container, nodeId, 2);
}

function scrollTreeItemToVisibleRowOffset(container: HTMLElement | null, nodeId: string | null, rowsBefore: number) {
  if (!container || !nodeId) {
    return;
  }
  const treeItems = Array.from(container.querySelectorAll<HTMLElement>('[role="treeitem"][data-node-id]'));
  const itemIndex = treeItems.findIndex((treeItem) => treeItem.dataset.nodeId === nodeId);
  if (itemIndex < 0) {
    return;
  }
  const anchorItem = treeItems[Math.max(itemIndex - rowsBefore, 0)];
  if (!anchorItem) {
    return;
  }
  const { top } = resolveTreeItemPosition(container, anchorItem);
  const maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);
  container.scrollTop = Math.max(0, Math.min(top, maxScrollTop));
}
const COMFORT_SCROLL_ANCHOR_RATIO = 0.38;

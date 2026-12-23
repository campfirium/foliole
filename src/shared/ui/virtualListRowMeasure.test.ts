import { Virtualizer } from '@tanstack/react-virtual';
import { expect, it } from 'vitest';

import { measureVirtualListRow } from './virtualListRowMeasure';

function createList() {
  const row = document.createElement('div');
  row.dataset.index = '0';
  const virtualizer = new Virtualizer<HTMLElement, Element>({
    count: 3,
    estimateSize: () => 40,
    getScrollElement: () => null,
    observeElementOffset: () => undefined,
    observeElementRect: () => undefined,
    scrollToFn: () => undefined
  });
  virtualizer.getTotalSize();
  return { row, virtualizer };
}

function resizeEntry(blockSize: number) {
  return { borderBoxSize: [{ blockSize, inlineSize: 200 }] } as unknown as ResizeObserverEntry;
}

it('keeps the known row height while the list is hidden', () => {
  const { row, virtualizer } = createList();
  virtualizer.resizeItem(0, 56);

  expect(measureVirtualListRow(row, resizeEntry(0), virtualizer)).toBe(56);
});

it('uses the estimate for a hidden row that was never measured', () => {
  const { row, virtualizer } = createList();

  expect(measureVirtualListRow(row, resizeEntry(0), virtualizer)).toBe(40);
});

it('accepts an empty row that is laid out', () => {
  const { row, virtualizer } = createList();
  row.getClientRects = () => [new DOMRect(0, 0, 200, 0)] as unknown as DOMRectList;

  expect(measureVirtualListRow(row, resizeEntry(0), virtualizer)).toBe(0);
});

it('follows a visible row that changes height', () => {
  const { row, virtualizer } = createList();
  virtualizer.resizeItem(0, 56);

  expect(measureVirtualListRow(row, resizeEntry(72), virtualizer)).toBe(72);
});

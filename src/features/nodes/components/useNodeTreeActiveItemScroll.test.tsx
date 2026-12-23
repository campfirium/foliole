import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useNodeTreeActiveItemScroll } from './useNodeTreeActiveItemScroll';

const ROW_HEIGHT = 30;
const ROW_COUNT = 40;
const SHOWN_HEIGHT = 100;
let containerHeight = 0;
let resizeCallbacks: Set<() => void>;

function List({ activeIndex }: { activeIndex: number }) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  useNodeTreeActiveItemScroll({ activeNodeId: `row-${activeIndex}`, scrollContainerRef });
  return (
    <div data-testid="list" ref={scrollContainerRef}>
      {Array.from({ length: ROW_COUNT }, (_, index) => (
        <div data-node-id={`row-${index}`} key={index} role="treeitem" aria-selected={false} />
      ))}
    </div>
  );
}

// A hidden list has no layout: every size and offset reads as zero.
function setListHeight(height: number) {
  containerHeight = height;
  act(() => {
    resizeCallbacks.forEach((callback) => callback());
    vi.runAllTimers();
  });
}

function rowIsVisible(list: HTMLElement, index: number) {
  const top = index * ROW_HEIGHT;
  return top + ROW_HEIGHT > list.scrollTop && top < list.scrollTop + containerHeight;
}

beforeEach(() => {
  vi.useFakeTimers();
  containerHeight = SHOWN_HEIGHT;
  resizeCallbacks = new Set();
  vi.stubGlobal('ResizeObserver', class {
    private notify: () => void;
    constructor(callback: () => void) { this.notify = callback; }
    observe() { resizeCallbacks.add(this.notify); }
    unobserve() { resizeCallbacks.delete(this.notify); }
    disconnect() { resizeCallbacks.delete(this.notify); }
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => containerHeight);
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() =>
    containerHeight === 0 ? 0 : ROW_COUNT * ROW_HEIGHT);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() =>
    containerHeight === 0 ? 0 : ROW_HEIGHT);
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return containerHeight === 0 ? 0 : Number(this.dataset.nodeId?.slice(4) ?? 0) * ROW_HEIGHT;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('shows the item that became active while the list was hidden once the list is back', () => {
  const view = render(<List activeIndex={0} />);
  const list = view.getByTestId('list');
  setListHeight(0);
  view.rerender(<List activeIndex={15} />);
  setListHeight(0);
  view.rerender(<List activeIndex={30} />);
  setListHeight(0);

  setListHeight(SHOWN_HEIGHT);

  expect(rowIsVisible(list, 30)).toBe(true);
});

it('leaves a manually scrolled list alone when it only changes size', () => {
  const view = render(<List activeIndex={30} />);
  const list = view.getByTestId('list');
  act(() => { vi.runAllTimers(); });
  expect(rowIsVisible(list, 30)).toBe(true);

  list.scrollTop = 0;
  setListHeight(SHOWN_HEIGHT * 2);

  expect(list.scrollTop).toBe(0);
});

it('waits for the row when the list renders it a few frames after returning', () => {
  const view = render(<List activeIndex={0} />);
  const list = view.getByTestId('list');
  setListHeight(0);
  view.rerender(<List activeIndex={30} />);
  setListHeight(0);
  const row = list.querySelector<HTMLElement>('[data-node-id="row-30"]')!;
  row.remove();

  containerHeight = SHOWN_HEIGHT;
  act(() => {
    resizeCallbacks.forEach((callback) => callback());
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
  });
  list.append(row);
  act(() => { vi.runAllTimers(); });

  expect(rowIsVisible(list, 30)).toBe(true);
});

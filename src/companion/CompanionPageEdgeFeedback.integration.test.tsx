import { act, fireEvent, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CompanionFlowEdgeGestures } from './CompanionFlowEdgeGestures';
import { chooseMode, mountPagedArticle, pointer, tap } from './companionPagedReading.test-support';
import { CompanionReadingPageNavigation } from './CompanionReadingPageNavigation';

vi.mock('@/features/editor/components/MarkdownEditor', () => ({ MarkdownEditor: () => <p>Reading body</p> }));
vi.mock('../shared/platform/companion/runtime/companionFlowGestureRegion', () => ({ setCompanionFlowGestureRegion: async () => undefined }));

beforeEach(() => window.localStorage.clear());
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); window.localStorage.clear(); });

const edge = () => screen.queryByTestId('companion-page-edge')?.dataset.pageEdge;

it('answers a tap on content that fits one screen and clears the answer by itself', () => {
  vi.useFakeTimers();
  const { surface, body } = mountPagedArticle();
  Object.defineProperty(surface, 'scrollHeight', { value: 812 });
  tap(body, 355);
  expect(edge()).toBe('end');
  act(() => { vi.advanceTimersByTime(600); });
  tap(body, 355);
  act(() => { vi.advanceTimersByTime(600); });
  expect(edge()).toBe('end');
  act(() => { vi.advanceTimersByTime(200); });
  expect(edge()).toBeUndefined();
});

it('stays quiet while pages turn and speaks only for a turn past either end', () => {
  const { surface, body } = mountPagedArticle();
  tap(body, 355);
  expect(surface.scrollTop).toBeGreaterThan(0);
  surface.scrollTop = 4000 - 812 - 100;
  tap(body, 355);
  expect(surface.scrollTop).toBe(4000 - 812);
  expect(edge()).toBeUndefined();
  pointer(body, 'pointerdown', 185, 500);
  pointer(body, 'pointerup', 185, 300);
  expect(edge()).toBe('end');
  tap(body, 20, 100);
  fireEvent.scroll(surface);
  expect(edge()).toBeUndefined();
  surface.scrollTop = 0;
  tap(body, 20, 100);
  expect(edge()).toBe('start');
});

it('answers Flow edge taps at the end without applying any Flow action', () => {
  const apply = vi.fn();
  function Wrapper({ children }: { children: ReactNode }) {
    return <CompanionReadingPageNavigation>{children}<CompanionFlowEdgeGestures enabled canUndo canRedo onApply={apply} /></CompanionReadingPageNavigation>;
  }
  const { surface } = mountPagedArticle({ wrapper: Wrapper });
  surface.scrollTop = 4000 - 812;
  const next = screen.getByTestId('flow-edge-redo');
  next.setPointerCapture = vi.fn();
  for (let i = 0; i < 3; i++) tap(next, 370);
  expect(edge()).toBe('end');
  expect(apply).not.toHaveBeenCalled();
});

it('gives no answer in continuous scrolling', () => {
  const { surface, body } = mountPagedArticle();
  chooseMode('Continuous scroll');
  Object.defineProperty(surface, 'scrollHeight', { value: 812 });
  tap(body, 355);
  expect(edge()).toBeUndefined();
});

it('draws the line without moving the content, at the top for a blocked turn back', () => {
  const { surface, body } = mountPagedArticle();
  const line = screen.getByTestId('companion-page-edge');
  expect(line.hidden).toBe(true);
  tap(body, 20, 100);
  expect(line.hidden).toBe(false);
  const startTop = parseFloat(line.style.top);
  surface.scrollTop = 4000 - 812;
  tap(body, 355);
  expect(parseFloat(line.style.top)).toBeGreaterThan(startTop);
  expect(surface.scrollTop).toBe(4000 - 812);
});

it('leaves the end to the divider of a visible review bar instead of drawing a second line', () => {
  const { surface, body } = mountPagedArticle();
  const line = screen.getByTestId('companion-page-edge');
  const bar = document.createElement('footer');
  bar.className = 'companion-review-footer';
  bar.getBoundingClientRect = () => new DOMRect(0, 748, 375, 64);
  surface.append(bar);
  surface.scrollTop = 4000 - 812;
  tap(body, 355);
  expect(edge()).toBe('end');
  expect(line.hidden).toBe(true);
});

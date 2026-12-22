import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { EditorAdapter } from '../features/editor/adapters/EditorAdapter';

import { resetCompanionEditorDisplayModeForTest, toggleCompanionEditorDisplayMode } from './companionEditorDisplayMode';
import { EDIT_TOGGLE_ANCHOR_RATIO, useCompanionDisplayModeScrollAnchor, useCompanionEditToggleScrollAnchor } from './useCompanionEditToggleScrollAnchor';

const SURFACE_TOP = 40;
const SURFACE_HEIGHT = 800;
const LINE_HEIGHT = 20;

/** A surface whose content lays out one line per 20px of document position. */
function createSurface(scrollTop: number) {
  const surface = document.createElement('section');
  surface.scrollTop = scrollTop;
  let currentScrollTop = scrollTop;
  Object.defineProperty(surface, 'scrollTop', {
    configurable: true,
    get: () => currentScrollTop,
    set: (value: number) => { currentScrollTop = Math.max(0, value); }
  });
  surface.getBoundingClientRect = () => ({ top: SURFACE_TOP, height: SURFACE_HEIGHT } as DOMRect);
  return surface;
}

function createEditor(surface: HTMLElement, contentTop: number) {
  const surfaceTop = () => surface.getBoundingClientRect().top;
  return {
    focus: vi.fn(),
    getDocumentPositionAtViewportY: (clientY: number) =>
      Math.floor((clientY - surfaceTop() + surface.scrollTop - contentTop) / LINE_HEIGHT),
    getPositionViewportTop: (position: number) => surfaceTop() + contentTop + position * LINE_HEIGHT - surface.scrollTop,
    setSelection: vi.fn()
  } as unknown as EditorAdapter & { focus: ReturnType<typeof vi.fn>; setSelection: ReturnType<typeof vi.fn> };
}

function flushFrames(count: number) {
  for (let index = 0; index < count; index += 1) vi.advanceTimersToNextFrame();
}

function useFakeFrames() {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] }); });
  afterEach(() => { vi.useRealTimers(); });
}

describe('useCompanionEditToggleScrollAnchor alignment', () => {
  useFakeFrames();

  it('keeps the anchored line at the same height after entering editing remounts the editor', () => {
    const surface = createSurface(2130);
    const { result } = renderHook(() => useCompanionEditToggleScrollAnchor({ current: surface }));
    const reading = createEditor(surface, 56);
    const anchoredPosition = reading.getDocumentPositionAtViewportY(SURFACE_TOP + SURFACE_HEIGHT * EDIT_TOGGLE_ANCHOR_RATIO)!;
    const anchoredTop = reading.getPositionViewportTop!(anchoredPosition)!;

    act(() => { result.current.capture(reading, true); });
    surface.scrollTop = 0;
    const editing = createEditor(surface, 120);
    act(() => {
      result.current.onEditorReady(editing);
      flushFrames(5);
    });

    expect(editing.getPositionViewportTop!(anchoredPosition)).toBe(anchoredTop);
    expect(editing.setSelection).toHaveBeenCalledWith({ from: anchoredPosition, to: anchoredPosition });
    expect(editing.focus).toHaveBeenCalled();
  });

  // Docked reading starts its surface below the toolbar, while the editing surface covers the whole screen.
  it.each([
    { from: 72, to: 0, editing: true, mode: 'entering editing' },
    { from: 0, to: 72, editing: false, mode: 'leaving editing' }
  ])('keeps the line at the same screen height when $mode moves the surface top', ({ from, to, editing }) => {
    const surface = createSurface(2130);
    const place = (top: number) => { surface.getBoundingClientRect = () => ({ top, height: SURFACE_HEIGHT - top } as DOMRect); };
    place(from);
    const { result } = renderHook(() => useCompanionEditToggleScrollAnchor({ current: surface }));
    const before = createEditor(surface, 56);
    const position = before.getDocumentPositionAtViewportY(from + (SURFACE_HEIGHT - from) * EDIT_TOGGLE_ANCHOR_RATIO)!;
    const screenTop = before.getPositionViewportTop!(position)!;

    act(() => { result.current.capture(before, editing); });
    place(to);
    surface.scrollTop = 0;
    const after = createEditor(surface, 56);
    act(() => {
      result.current.onEditorReady(after);
      flushFrames(5);
    });

    expect(after.getPositionViewportTop!(position)).toBe(screenTop);
  });

  it('restores the reading position on exit without moving the caret or focusing', () => {
    const surface = createSurface(2251);
    const { result } = renderHook(() => useCompanionEditToggleScrollAnchor({ current: surface }));
    const editing = createEditor(surface, 120);
    const anchoredPosition = editing.getDocumentPositionAtViewportY(SURFACE_TOP + SURFACE_HEIGHT * EDIT_TOGGLE_ANCHOR_RATIO)!;
    const anchoredTop = editing.getPositionViewportTop!(anchoredPosition)!;

    act(() => { result.current.capture(editing, false); });
    surface.scrollTop = 0;
    const reading = createEditor(surface, 56);
    act(() => {
      result.current.onEditorReady(reading);
      flushFrames(5);
    });

    expect(reading.getPositionViewportTop!(anchoredPosition)).toBe(anchoredTop);
    expect(reading.setSelection).not.toHaveBeenCalled();
    expect(reading.focus).not.toHaveBeenCalled();
  });

});

describe('useCompanionEditToggleScrollAnchor late keyboard', () => {
  useFakeFrames();

  function enterEditing(scrollTop: number) {
    const surface = createSurface(scrollTop);
    const { result } = renderHook(() => useCompanionEditToggleScrollAnchor({ current: surface }));
    act(() => { result.current.capture(createEditor(surface, 56), true); });
    surface.scrollTop = 0;
    const editing = createEditor(surface, 120);
    act(() => {
      result.current.onEditorReady(editing);
      flushFrames(5);
    });
    return surface;
  }

  /** The keyboard resizes the window and the platform scrolls the caret on its own. */
  function openKeyboard(surface: HTMLElement) {
    act(() => {
      vi.advanceTimersByTime(900);
      surface.scrollTop += 300;
      window.dispatchEvent(new Event('resize'));
      flushFrames(5);
    });
  }

  it('realigns when the keyboard arrives after the line had already settled', () => {
    const surface = enterEditing(2130);
    const settled = surface.scrollTop;

    openKeyboard(surface);

    expect(surface.scrollTop).toBe(settled);
  });

  it('keeps the start of the document clear of the editing toolbar', () => {
    const surface = enterEditing(0);
    expect(surface.scrollTop).toBe(0);

    openKeyboard(surface);

    expect(surface.scrollTop).toBe(0);
  });

  it('leaves the position alone once the reader types', () => {
    const surface = enterEditing(2130);
    const settled = surface.scrollTop;
    act(() => { document.dispatchEvent(new Event('beforeinput')); });

    openKeyboard(surface);

    expect(surface.scrollTop).toBe(settled + 300);
  });
});

describe('useCompanionEditToggleScrollAnchor release', () => {
  useFakeFrames();

  it('lets the reader take over before the remounted editor is aligned', () => {
    const surface = createSurface(1200);
    const { result } = renderHook(() => useCompanionEditToggleScrollAnchor({ current: surface }));
    act(() => { result.current.capture(createEditor(surface, 56), false); });
    surface.scrollTop = 0;

    act(() => {
      document.dispatchEvent(new Event('pointerdown'));
      result.current.onEditorReady(createEditor(surface, 56));
      flushFrames(5);
    });

    expect(surface.scrollTop).toBe(0);
  });

  it('ignores an editor that becomes ready long after the toggle', () => {
    const surface = createSurface(1200);
    const { result } = renderHook(() => useCompanionEditToggleScrollAnchor({ current: surface }));
    act(() => { result.current.capture(createEditor(surface, 56), false); });
    surface.scrollTop = 0;

    act(() => {
      vi.advanceTimersByTime(5000);
      result.current.onEditorReady(createEditor(surface, 56));
      flushFrames(5);
    });

    expect(surface.scrollTop).toBe(0);
  });
});

describe('useCompanionDisplayModeScrollAnchor', () => {
  useFakeFrames();
  afterEach(() => {
    window.localStorage.clear();
    resetCompanionEditorDisplayModeForTest();
  });

  function switchMode(editing: boolean) {
    const surface = createSurface(2130);
    const before = createEditor(surface, 56);
    const { result } = renderHook(() => {
      const anchor = useCompanionEditToggleScrollAnchor({ current: surface });
      useCompanionDisplayModeScrollAnchor(editing, () => anchor.capture(before, false));
      return anchor;
    });
    act(() => { toggleCompanionEditorDisplayMode(); });
    surface.scrollTop = 0;
    const after = createEditor(surface, 56);
    act(() => {
      result.current.onEditorReady(after);
      flushFrames(5);
    });
    return { after, surface };
  }

  it('keeps the line when switching between source and live preview, without opening the keyboard', () => {
    const { after, surface } = switchMode(true);
    expect(surface.scrollTop).toBe(2130);
    expect(after.focus).not.toHaveBeenCalled();
    expect(after.setSelection).not.toHaveBeenCalled();
  });

  it('ignores the mode while reading, which always renders live preview', () => {
    expect(switchMode(false).surface.scrollTop).toBe(0);
  });
});

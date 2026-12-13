import { act, fireEvent, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { defaultSidebarTiers } from '../../features/settings/model/sidebarLayoutTiers';
import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import * as windowControls from '../../shared/platform/windowControls';
import { useDismissibleSurface } from '../../shared/ui/useDismissibleSurface';
import { closeFeedView, openFeedView } from '../components/feed/feedViewStore';
import type { WorkspaceLayoutChromeProps } from '../components/workspaceLayoutPropGroups';


import { useCompactWorkspaceSidebars } from './useCompactWorkspaceSidebars';

function createChrome(): WorkspaceLayoutChromeProps {
  return {
    isImmersiveMode: false,
    isResizingList: false,
    isResizingRightSidebar: false,
    isListCollapsed: false,
    isRightSidebarCollapsed: false,
    listWidth: 484,
    rightSidebarWidth: 320,
    onResetLayout: vi.fn(),
    onSplitterKeyDown: vi.fn(),
    onSplitterPointerDown: vi.fn(),
    onRightSidebarSplitterKeyDown: vi.fn(),
    onRightSidebarSplitterPointerDown: vi.fn(),
    onEnterImmersiveEdit: vi.fn(),
    onEnterImmersiveMode: vi.fn(),
    onExitImmersiveMode: vi.fn(),
    onToggleImmersiveMode: vi.fn(),
    onToggleListVisibility: vi.fn(),
    onSetListWidth: vi.fn(),
    onSetRightSidebarWidth: vi.fn(),
    onToggleBothSidebarVisibility: vi.fn(),
    onToggleRightSidebarVisibility: vi.fn()
  };
}

function installViewport(initialWidth: number) {
  let width = initialWidth;
  const queries = new Map<string, MediaQueryList>();
  vi.stubGlobal('matchMedia', (query: string) => {
    const existing = queries.get(query);
    if (existing) return existing;
    const events = new EventTarget();
    const media: MediaQueryList = {
      media: query,
      get matches() { return width <= (query.includes('1080') ? 1080 : 1279); },
      onchange: null,
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
      dispatchEvent: events.dispatchEvent.bind(events),
      addListener: vi.fn(),
      removeListener: vi.fn()
    };
    queries.set(query, media);
    return media;
  });
  return (nextWidth: number) => act(() => {
    const previous = [...queries.values()].map((query) => query.matches);
    width = nextWidth;
    [...queries.values()].forEach((query, index) => {
      if (previous[index] !== query.matches) query.dispatchEvent(new Event('change'));
    });
  });
}

afterEach(() => vi.unstubAllGlobals());

it('keeps sidebars docked when media queries are unavailable', () => {
  vi.stubGlobal('matchMedia', undefined);
  const chrome = createChrome();
  const { result } = renderHook(() => useCompactWorkspaceSidebars(chrome));

  expect(result.current.isListCollapsed).toBe(false);
  expect(result.current.isRightSidebarCollapsed).toBe(false);
  act(() => result.current.onToggleListVisibility());
  expect(chrome.onToggleListVisibility).toHaveBeenCalledOnce();
});

it('opens one temporary sidebar at a time without changing docked preferences', () => {
  installViewport(1000);
  const chrome = createChrome();
  const { result } = renderHook(() => useCompactWorkspaceSidebars(chrome));
  expect(result.current.isListCollapsed).toBe(true);
  expect(result.current.isRightSidebarCollapsed).toBe(true);
  act(() => result.current.onToggleListVisibility());
  expect(result.current.isListCollapsed).toBe(false);
  act(() => result.current.onToggleRightSidebarVisibility());
  expect(result.current.isListCollapsed).toBe(true);
  expect(result.current.isRightSidebarCollapsed).toBe(false);
  act(() => result.current.onToggleRightSidebarVisibility());
  expect(result.current.isRightSidebarCollapsed).toBe(true);
  expect(chrome.onToggleListVisibility).not.toHaveBeenCalled();
  expect(chrome.onToggleRightSidebarVisibility).not.toHaveBeenCalled();
});

it('dismisses temporary sidebars through Escape, outside dismissal and the combined command', () => {
  installViewport(1000);
  const { result } = renderHook(() => useCompactWorkspaceSidebars(createChrome()));
  act(() => result.current.onToggleBothSidebarVisibility());
  expect(result.current.isListCollapsed).toBe(false);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(result.current.isListCollapsed).toBe(true);
  act(() => result.current.onToggleRightSidebarVisibility());
  act(() => result.current.compactSidebars?.dismiss());
  expect(result.current.isRightSidebarCollapsed).toBe(true);
  act(() => result.current.onToggleRightSidebarVisibility());
  act(() => result.current.onToggleBothSidebarVisibility());
  expect(result.current.isRightSidebarCollapsed).toBe(true);
});

it('restores docked visibility on widening and clears temporary state on breakpoint changes', () => {
  const resize = installViewport(1000);
  const chrome = { ...createChrome(), isRightSidebarCollapsed: true };
  const { result } = renderHook(() => useCompactWorkspaceSidebars(chrome));
  act(() => result.current.onToggleRightSidebarVisibility());
  resize(1400);
  expect(result.current.isListCollapsed).toBe(false);
  expect(result.current.isRightSidebarCollapsed).toBe(true);
  act(() => result.current.onToggleBothSidebarVisibility());
  expect(chrome.onToggleBothSidebarVisibility).toHaveBeenCalledOnce();
  resize(1000);
  expect(result.current.isListCollapsed).toBe(true);
  expect(result.current.isRightSidebarCollapsed).toBe(true);
});

it('keeps the left sidebar docked in medium windows and closes overlays in immersive mode', () => {
  installViewport(1200);
  const chrome = createChrome();
  const { result, rerender } = renderHook((props) => useCompactWorkspaceSidebars(props), { initialProps: chrome });
  act(() => result.current.onToggleListVisibility());
  expect(chrome.onToggleListVisibility).toHaveBeenCalledOnce();
  act(() => result.current.onToggleBothSidebarVisibility());
  expect(result.current.isRightSidebarCollapsed).toBe(false);
  rerender({ ...chrome, isImmersiveMode: true });
  expect(result.current.compactSidebars?.openSide).toBeNull();
});

it('floats only the sidebars needed for the requested PDF width and restores docking when it clears', () => {
  installViewport(1600);
  vi.stubGlobal('innerWidth', 1600);
  const chrome = createChrome();
  const { result, rerender } = renderHook((width) => useCompactWorkspaceSidebars(chrome, width), { initialProps: 700 });
  expect(result.current.compactSidebars).toMatchObject({ leftFloating: false, rightFloating: false });
  rerender(900);
  expect(result.current.compactSidebars).toMatchObject({ leftFloating: false, rightFloating: true });
  rerender(1250);
  expect(result.current.compactSidebars).toMatchObject({ leftFloating: true, rightFloating: true });
  act(() => result.current.onToggleRightSidebarVisibility());
  expect(result.current.compactSidebars?.openSide).toBe('right');
  rerender(0);
  expect(result.current.compactSidebars).toMatchObject({ leftFloating: false, rightFloating: false, openSide: null });
  expect(chrome.onToggleRightSidebarVisibility).not.toHaveBeenCalled();
});

it.each([
  { layout: 'default', middleLeft: 'dock', middleRight: 'edge', leftFirst: false },
  { layout: 'right preferred', middleLeft: 'edge', middleRight: 'dock', leftFirst: true },
  { layout: 'tied', middleLeft: 'dock', middleRight: 'dock', leftFirst: true }
] as const)('follows the $layout layout as the PDF grows and shrinks', async ({ middleLeft, middleRight, leftFirst }) => {
  installViewport(1600);
  vi.stubGlobal('innerWidth', 1600);
  const key = APP_SETTINGS_STORAGE_KEYS.sidebarLayoutTiers;
  const tiers = defaultSidebarTiers.map(tier => tier.id === 'medium' ? {
    ...tier,
    left: { ...tier.left, mode: middleLeft },
    right: { ...tier.right, mode: middleRight }
  } : tier);
  localStorage.setItem(key, JSON.stringify(tiers));
  const metrics = vi.spyOn(windowControls, 'queryWindowSidebarLayoutMetrics')
    .mockResolvedValue({ windowWidth: 1600, workAreaWidth: 1600 });
  try {
    const chrome = createChrome();
    const { result, rerender } = renderHook(width => useCompactWorkspaceSidebars(chrome, width), { initialProps: 700 });
    await waitFor(() => expect(result.current.compactSidebars?.tiered).toBe(true));
    const expectFloating = (leftFloating: boolean, rightFloating: boolean) =>
      expect(result.current.compactSidebars).toMatchObject({ leftFloating, rightFloating });
    expectFloating(false, false);
    rerender(1000);
    expectFloating(leftFirst, !leftFirst);
    rerender(1300);
    expectFloating(true, true);
    rerender(1000);
    expectFloating(leftFirst, !leftFirst);
    rerender(0);
    expectFloating(false, false);
    expect(localStorage.getItem(key)).toBe(JSON.stringify(tiers));
  } finally {
    metrics.mockRestore();
    localStorage.removeItem(key);
  }
});

it('gives Feed its own tiers so resizing one surface never moves the other', async () => {
  installViewport(1600);
  vi.stubGlobal('innerWidth', 1640);
  localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.sidebarLayoutTiers, JSON.stringify(defaultSidebarTiers));
  const metrics = vi.spyOn(windowControls, 'queryWindowSidebarLayoutMetrics')
    .mockResolvedValue({ windowWidth: 1600, workAreaWidth: 1600 });
  try {
    const chrome = createChrome();
    const { result } = renderHook(() => useCompactWorkspaceSidebars(chrome));
    await waitFor(() => expect(result.current.compactSidebars?.tiered).toBe(true));
    const libraryList = result.current.listWidth;
    const libraryRight = result.current.isRightSidebarCollapsed;
    act(() => openFeedView());
    // Feed starts from the library's tiers, with its own left width (250 tree + 400 posts) and the right sidebar closed.
    expect(result.current.listWidth).toBeCloseTo(650);
    const feedDefault = result.current.listWidth;
    expect(result.current.isRightSidebarCollapsed).toBe(true);
    const handle = document.createElement('div');
    act(() => result.current.onSplitterKeyDown({ key: 'ArrowRight', preventDefault: () => undefined, currentTarget: handle } as never));
    await waitFor(() => expect(result.current.listWidth).toBeGreaterThan(feedDefault));
    const feedList = result.current.listWidth;
    expect(localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.feedSidebarLayoutTiers)).not.toBeNull();
    act(() => closeFeedView());
    expect(result.current.listWidth).toBeCloseTo(libraryList);
    expect(result.current.isRightSidebarCollapsed).toBe(libraryRight);
    act(() => openFeedView());
    expect(result.current.listWidth).toBeCloseTo(feedList);
    act(() => closeFeedView());
  } finally {
    metrics.mockRestore();
    localStorage.clear();
  }
});

it('keeps a surface opened after the sidebar above it on Escape', () => {
  installViewport(1000);
  const { result } = renderHook(() => useCompactWorkspaceSidebars(createChrome()));
  act(() => result.current.onToggleListVisibility());
  const surface = vi.fn();
  renderHook(() => useDismissibleSurface({ onDismiss: surface }));
  // Switching sides used to re-register the sidebar above the surface.
  act(() => result.current.onToggleRightSidebarVisibility());

  fireEvent.keyDown(window, { key: 'Escape' });

  expect(surface).toHaveBeenCalledTimes(1);
  expect(result.current.isRightSidebarCollapsed).toBe(false);
});

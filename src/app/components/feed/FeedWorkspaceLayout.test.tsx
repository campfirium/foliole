import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { loadFeedLayoutPreference, saveFeedLayoutPreference } from '../../../store/workspaceLayoutPrefs';
import type { WorkspaceRightPanelId } from '../WorkspaceTopToolbar';

import { useFeedWorkspaceLayout } from './FeedWorkspaceLayout';

const mode = vi.hoisted(() => ({ open: false }));
vi.mock('./FeedModeContext', () => ({ useFeedMode: () => (mode.open ? {} : null) }));

function makeChrome(overrides: Record<string, unknown> = {}) {
  return {
    activeRightPanelId: 'details' as WorkspaceRightPanelId,
    isListCollapsed: false,
    isRightSidebarCollapsed: false,
    listWidth: 300,
    onSetListWidth: vi.fn(),
    onSetRightSidebarWidth: vi.fn(),
    onToggleListVisibility: vi.fn(),
    onToggleRightSidebarVisibility: vi.fn(),
    rightSidebarWidth: 320,
    setActiveRightPanelId: vi.fn(),
    ...overrides
  };
}

beforeEach(() => {
  window.localStorage.clear();
  mode.open = false;
});

it('opens Feed with its own remembered layout and starts with the right sidebar collapsed', () => {
  saveFeedLayoutPreference({ listCollapsed: true, listWidth: 410, rightPanel: 'assistant', rightSidebarCollapsed: false, rightSidebarWidth: 360 });
  const chrome = makeChrome();
  const { rerender } = renderHook(() => useFeedWorkspaceLayout(chrome));
  mode.open = true;
  rerender();
  expect(chrome.onSetListWidth).toHaveBeenCalledWith(410);
  expect(chrome.onSetRightSidebarWidth).toHaveBeenCalledWith(360);
  expect(chrome.onToggleListVisibility).toHaveBeenCalledTimes(1);
  expect(chrome.onToggleRightSidebarVisibility).not.toHaveBeenCalled();
  expect(chrome.setActiveRightPanelId).toHaveBeenCalledWith('assistant');
});

it('collapses the right sidebar on the first visit and hands the library layout back when Feed closes', () => {
  let chrome = makeChrome();
  const { rerender } = renderHook(() => useFeedWorkspaceLayout(chrome));
  mode.open = true;
  rerender();
  expect(chrome.onToggleRightSidebarVisibility).toHaveBeenCalledTimes(1);
  expect(chrome.setActiveRightPanelId).toHaveBeenCalledWith('outline');
  // Feed-side edits while open: narrower list, assistant panel, sidebar left collapsed.
  chrome = { ...chrome, activeRightPanelId: 'assistant', isRightSidebarCollapsed: true, listWidth: 250, rightSidebarWidth: 400 };
  rerender();
  mode.open = false;
  rerender();
  expect(loadFeedLayoutPreference({ listWidth: 0, rightSidebarWidth: 0 })).toEqual({
    listCollapsed: false, listWidth: 250, rightPanel: 'assistant', rightSidebarCollapsed: true, rightSidebarWidth: 400
  });
  expect(chrome.onSetListWidth).toHaveBeenLastCalledWith(300);
  expect(chrome.onSetRightSidebarWidth).toHaveBeenLastCalledWith(320);
  expect(chrome.setActiveRightPanelId).toHaveBeenLastCalledWith('details');
  expect(chrome.onToggleRightSidebarVisibility).toHaveBeenCalledTimes(2);
});

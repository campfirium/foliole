import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const showAppRuntimeNotice = vi.hoisted(() => vi.fn());
const openWorkspaceNodeWithPreparedDocument = vi.hoisted(() => vi.fn());
const refreshWorkspaceStateWithScope = vi.hoisted(() => vi.fn());
const store = vi.hoisted(() => ({
  activeNodeId: 'node-old',
  libraryScope: 'library-a',
  nodeOrder: [] as string[],
  nodesById: {} as Record<string, unknown>,
  openNode: vi.fn(),
  trashedNodeIds: [] as string[]
}));

vi.mock('../../shared/localization/LocalizationProvider', () => ({ useTranslation: () => (key: string) => key }));
vi.mock('../../shared/ui/AppRuntimeNotice', () => ({ showAppRuntimeNotice }));
vi.mock('../../store/workspaceNodePreparation', () => ({ openWorkspaceNodeWithPreparedDocument }));
vi.mock('../../store/workspaceRefreshScheduler', () => ({
  refreshWorkspaceState: vi.fn(),
  refreshWorkspaceStateWithScope
}));
vi.mock('../../store/workspaceStore', () => ({ useWorkspaceStore: { getState: () => store } }));

import { openExternalUrl } from '../../shared/platform/runtimeExternalNavigation';

import { useNodeLinkNavigation } from './useNodeLinkNavigation';

const onSelectNode = vi.fn((nodeId: string) => { store.activeNodeId = nodeId; });

beforeEach(() => {
  vi.clearAllMocks();
  store.activeNodeId = 'node-old';
  store.nodesById = { 'node-a': { id: 'node-a' }, 'node-b': { id: 'node-b' } };
  store.trashedNodeIds = [];
  refreshWorkspaceStateWithScope.mockResolvedValue(undefined);
});

it('opens the content of a link clicked in the app without a system round trip', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  renderHook(() => useNodeLinkNavigation(true, onSelectNode));
  await act(() => openExternalUrl('foliole://node/node-a'));

  await waitFor(() => expect(onSelectNode).toHaveBeenCalledWith('node-a'));
  expect(open).not.toHaveBeenCalled();
  expect(showAppRuntimeNotice).not.toHaveBeenCalled();
});

it.each([
  ['missing', 'foliole://node/gone'],
  ['trashed', 'foliole://node/node-b'],
  ['broken', 'foliole://node/']
])('stays on the current page for %s content', async (_kind, link) => {
  store.trashedNodeIds = ['node-b'];
  renderHook(() => useNodeLinkNavigation(true, onSelectNode));
  await act(() => openExternalUrl(link));

  await waitFor(() => expect(showAppRuntimeNotice).toHaveBeenCalledTimes(1));
  expect(onSelectNode).not.toHaveBeenCalled();
  expect(store.activeNodeId).toBe('node-old');
});

it('opens only the last of two links', async () => {
  const waiting: Array<() => void> = [];
  refreshWorkspaceStateWithScope.mockImplementation(() => new Promise<void>((resolve) => waiting.push(resolve)));
  renderHook(() => useNodeLinkNavigation(true, onSelectNode));
  await act(() => openExternalUrl('foliole://node/node-a'));
  await act(() => openExternalUrl('foliole://node/node-b'));
  await act(async () => { waiting.reverse().forEach((resolve) => resolve()); });

  await waitFor(() => expect(onSelectNode).toHaveBeenCalledWith('node-b'));
  expect(onSelectNode).toHaveBeenCalledTimes(1);
});

it('does not listen until the workspace is ready', async () => {
  const onNodeLinkOpened = vi.fn(() => () => undefined);
  (window as { electronAPI?: unknown }).electronAPI = { invoke: vi.fn(), onNodeLinkOpened };
  try {
    const { rerender } = renderHook(({ ready }) => useNodeLinkNavigation(ready, onSelectNode), {
      initialProps: { ready: false }
    });
    expect(onNodeLinkOpened).not.toHaveBeenCalled();
    rerender({ ready: true });
    expect(onNodeLinkOpened).toHaveBeenCalledTimes(1);
  } finally {
    delete (window as { electronAPI?: unknown }).electronAPI;
  }
});

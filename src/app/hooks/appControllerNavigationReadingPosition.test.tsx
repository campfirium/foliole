import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { useWorkspaceStore, type NodeViewState } from '../../store/workspaceStore';

import {
  useActiveNodeReadingPositionRestore,
  useNavigationReadingPosition
} from './appControllerNavigationReadingPosition';
import type { ReadingPositionSyncState } from './useAppRuntime';

const runtimeRepository = vi.hoisted(() => ({
  hasWorkspaceRuntimeRepository: vi.fn(() => false),
  loadReadingResumeFromRuntime: vi.fn()
}));

vi.mock('../../shared/platform/workspaceRuntimeRepository', () => runtimeRepository);

beforeEach(() => {
  runtimeRepository.hasWorkspaceRuntimeRepository.mockReset().mockReturnValue(false);
  runtimeRepository.loadReadingResumeFromRuntime.mockReset();
  useWorkspaceStore.setState({ nodeViewById: {}, nodesById: {} });
});

function createRuntime() {
  return {
    bumpReadingPositionRequest: vi.fn(),
    flushPendingEditorDraft: vi.fn(),
    flushPendingEditorDraftImmediately: vi.fn(),
    lastExpandedRightSidebarWidthRef: { current: null },
    readingPositionRef: { current: { nodeId: null, selection: null } },
    readingPositionRestoreCommandRef: { current: { nodeId: null, command: null } },
    readingPositionRestoreCommandSeqRef: { current: 0 },
    readingPositionSyncRef: {
      current: { nodeId: null, state: null as ReadingPositionSyncState | null }
    },
    recentCommandIds: [],
    registerPendingEditorDraftFlush: vi.fn()
  };
}

it('does not invent a selection when navigation only has scroll state', () => {
  const runtime = createRuntime();
  const nodeViewById: Record<string, NodeViewState | undefined> = {
    'node-2': {
      scrollTop: 5400,
      selection: null
    }
  };

  const view = renderHook(() => useNavigationReadingPosition(runtime as never, nodeViewById, vi.fn()));

  expect(view.result.current.applyNavigationReadingPosition({ focusAnchor: null, nodeId: 'node-2' })).toBe(true);
  expect(runtime.bumpReadingPositionRequest).toHaveBeenCalledTimes(1);
  expect(runtime.readingPositionRef.current).toEqual({ nodeId: 'node-2', selection: null });
  expect(runtime.readingPositionRestoreCommandRef.current.command).toMatchObject({
    reason: 'node-navigation',
    scrollTop: 5400,
    selection: null
  });
  expect(runtime.readingPositionSyncRef.current.state).toMatchObject({
    reason: 'node-navigation',
    targetScrollTop: 5400,
    targetSelection: null
  });
});

it('restores the latest saved position through a callback held from an earlier render', () => {
  runtimeRepository.hasWorkspaceRuntimeRepository.mockReturnValue(true);
  const runtime = createRuntime();
  const stale = { 'node-2': { readingOffset: 591, scrollTop: 0, selection: null } };
  const view = renderHook(() => useNavigationReadingPosition(runtime as never, stale, vi.fn()));
  const held = view.result.current.applyNavigationReadingPosition;
  useWorkspaceStore.setState({ nodesById: { 'node-2': { content: '', id: 'node-2' } } as never });
  useWorkspaceStore.getState().setNodeViewState('node-2', { readingOffset: 977, scrollTop: 0, selection: null });

  held({ focusAnchor: null, nodeId: 'node-2' });

  expect(runtime.readingPositionRef.current).toEqual({ nodeId: 'node-2', selection: { from: 977, to: 977 } });
});

it('does not wait for a saved position in a document that is now empty', () => {
  runtimeRepository.hasWorkspaceRuntimeRepository.mockReturnValue(true);
  const runtime = createRuntime();
  const views = { 'node-2': { readingOffset: 977, scrollTop: 0, selection: null } };
  useWorkspaceStore.setState({
    nodesById: { 'node-2': { bodyStatus: 'empty', content: '', hasContent: false, hasReveal: false, id: 'node-2', reveal: null } } as never
  });
  const view = renderHook(() => useNavigationReadingPosition(runtime as never, views, vi.fn()));

  view.result.current.applyNavigationReadingPosition({ focusAnchor: null, nodeId: 'node-2' });

  expect(runtime.readingPositionSyncRef.current.state).toBeNull();
});

it('creates a one-shot centered restore command for text anchor navigation', () => {
  const runtime = createRuntime();
  const view = renderHook(() => useNavigationReadingPosition(runtime as never, {}, vi.fn()));

  expect(
    view.result.current.applyNavigationReadingPosition({
      nodeId: 'node-2',
      focusAnchor: {
        id: 'hl-1',
        kind: 'highlight',
        locator: { from: 88, originalText: 'needle', to: 94 }
      }
    })
  ).toBe(true);
  expect(runtime.readingPositionRef.current).toEqual({
    nodeId: 'node-2',
    selection: { from: 88, to: 88 }
  });
  expect(runtime.readingPositionRestoreCommandRef.current.command).toMatchObject({
    commandId: 'reading-position-1',
    reason: 'anchor-navigation',
    scrollTop: 0,
    selection: { from: 88, to: 88 },
    targetViewportMode: 'center'
  });
});

it('centers a stale text anchor at its unique current location', () => {
  const runtime = createRuntime();
  const nodesById = {
    'node-2': {
      content: 'Inserted before needle after',
      id: 'node-2'
    }
  } as never;
  const view = renderHook(() => useNavigationReadingPosition(runtime as never, {}, vi.fn(), nodesById));

  expect(
    view.result.current.applyNavigationReadingPosition({
      nodeId: 'node-2',
      focusAnchor: {
        id: 'hl-stale',
        kind: 'highlight',
        locator: { from: 88, originalText: 'needle', to: 94 }
      }
    })
  ).toBe(true);
  expect(runtime.readingPositionRestoreCommandRef.current.command).toMatchObject({
    reason: 'anchor-navigation',
    selection: { from: 16, to: 16 },
    targetViewportMode: 'center'
  });
});

it('creates one active-node restore command from persisted view state', () => {
  const runtime = createRuntime();
  const nodeViewById: Record<string, NodeViewState | undefined> = {
    'node-1': {
      scrollTop: 5400,
      selection: { from: 48000, to: 48024 }
    }
  };

  const view = renderHook(
    ({ hydrated }) => useActiveNodeReadingPositionRestore(runtime as never, 'node-1', nodeViewById, hydrated),
    { initialProps: { hydrated: false } }
  );
  expect(runtime.bumpReadingPositionRequest).not.toHaveBeenCalled();

  view.rerender({ hydrated: true });
  view.rerender({ hydrated: true });

  expect(runtime.bumpReadingPositionRequest).toHaveBeenCalledTimes(1);
  expect(runtime.readingPositionRestoreCommandRef.current.command).toMatchObject({
    reason: 'active-node-restore',
    scrollTop: 5400,
    selection: { from: 48000, to: 48000 }
  });
});

it('resumes a newly opened article at the shared position even without a local view', async () => {
  runtimeRepository.hasWorkspaceRuntimeRepository.mockReturnValue(true);
  runtimeRepository.loadReadingResumeFromRuntime.mockResolvedValue({
    nodeId: 'node-1', contentHash: 'a'.repeat(64), libraryEpoch: 'library', clock: { A: 1 }, offset: 12_000
  });
  const runtime = createRuntime();
  const view = renderHook(({ views }) =>
    useActiveNodeReadingPositionRestore(runtime as never, 'node-1', views, true),
  { initialProps: { views: {} as Record<string, NodeViewState> } });

  await waitFor(() => expect(runtime.readingPositionRestoreCommandRef.current.command).toMatchObject({
    targetViewportMode: 'reading-position', selection: { from: 12_000, to: 12_000 }
  }));
  view.rerender({ views: { 'node-1': { scrollTop: 200, selection: null } } });
  expect(runtimeRepository.loadReadingResumeFromRuntime).toHaveBeenCalledTimes(1);
  expect(runtime.bumpReadingPositionRequest).toHaveBeenCalledTimes(1);
});

it('leaves a reader who scrolled during the shared lookup where they are', async () => {
  runtimeRepository.hasWorkspaceRuntimeRepository.mockReturnValue(true);
  const result = { nodeId: 'node-1', offset: 12_000 };
  let resolve!: (value: typeof result) => void;
  runtimeRepository.loadReadingResumeFromRuntime.mockReturnValue(new Promise(done => { resolve = done; }));
  const runtime = { ...createRuntime(), readingResumeMovedNodeIdRef: { current: null as string | null } };
  renderHook(() => useActiveNodeReadingPositionRestore(runtime as never, 'node-1', {}, true));

  runtime.readingResumeMovedNodeIdRef.current = 'node-1';
  await act(async () => resolve(result));

  expect(runtime.bumpReadingPositionRequest).not.toHaveBeenCalled();
});

it('restores the locally saved position in the same step as a plain document switch', () => {
  runtimeRepository.hasWorkspaceRuntimeRepository.mockReturnValue(true);
  const runtime = createRuntime();
  const nodeViewById: Record<string, NodeViewState | undefined> = {
    'node-2': { readingOffset: 9_000, scrollTop: 0, selection: null }
  };
  const view = renderHook(() => useNavigationReadingPosition(runtime as never, nodeViewById, vi.fn()));

  expect(view.result.current.applyNavigationReadingPosition({ focusAnchor: null, nodeId: 'node-2' })).toBe(true);
  expect(runtime.readingPositionRestoreCommandRef.current.command).toMatchObject({
    nodeId: 'node-2',
    reason: 'node-navigation',
    selection: { from: 9_000, to: 9_000 },
    targetViewportMode: 'reading-position'
  });
});

it('leaves a never-read document alone on a plain switch', () => {
  runtimeRepository.hasWorkspaceRuntimeRepository.mockReturnValue(true);
  const runtime = createRuntime();
  const view = renderHook(() => useNavigationReadingPosition(runtime as never, {}, vi.fn()));

  expect(view.result.current.applyNavigationReadingPosition({ focusAnchor: null, nodeId: 'node-2' })).toBe(true);
  expect(runtime.readingPositionRestoreCommandRef.current.command).toBeNull();
});

function seedLocalSwitchCommand(runtime: ReturnType<typeof createRuntime>) {
  runtime.readingPositionRestoreCommandSeqRef.current = 1;
  runtime.readingPositionRestoreCommandRef.current = {
    nodeId: 'node-1',
    command: {
      commandId: 'reading-position-1',
      nodeId: 'node-1',
      reason: 'node-navigation',
      selection: { from: 100, to: 100 },
      startedAt: 0,
      targetViewportMode: 'reading-position'
    }
  } as never;
}

it('corrects a local switch restore when the shared position differs', async () => {
  runtimeRepository.hasWorkspaceRuntimeRepository.mockReturnValue(true);
  runtimeRepository.loadReadingResumeFromRuntime.mockResolvedValue({
    nodeId: 'node-1', contentHash: 'a'.repeat(64), libraryEpoch: 'library', clock: { A: 1 }, offset: 5_000
  });
  const runtime = createRuntime();
  seedLocalSwitchCommand(runtime);
  const views = { 'node-1': { readingOffset: 100, scrollTop: 0, selection: null } };

  renderHook(() => useActiveNodeReadingPositionRestore(runtime as never, 'node-1', views, true));

  await waitFor(() => expect(runtime.readingPositionRestoreCommandRef.current.command).toMatchObject({
    reason: 'active-node-restore', selection: { from: 5_000, to: 5_000 }, targetViewportMode: 'reading-position'
  }));
});

it('keeps a local switch restore when the shared position matches it', async () => {
  runtimeRepository.hasWorkspaceRuntimeRepository.mockReturnValue(true);
  runtimeRepository.loadReadingResumeFromRuntime.mockResolvedValue({
    nodeId: 'node-1', contentHash: 'a'.repeat(64), libraryEpoch: 'library', clock: { A: 1 }, offset: 100
  });
  const runtime = createRuntime();
  seedLocalSwitchCommand(runtime);
  const views = { 'node-1': { readingOffset: 100, scrollTop: 0, selection: null } };

  renderHook(() => useActiveNodeReadingPositionRestore(runtime as never, 'node-1', views, true));

  await waitFor(() => expect(runtimeRepository.loadReadingResumeFromRuntime).toHaveBeenCalledTimes(1));
  await Promise.resolve();
  expect(runtime.readingPositionRestoreCommandRef.current.command).toMatchObject({ commandId: 'reading-position-1' });
  expect(runtime.bumpReadingPositionRequest).not.toHaveBeenCalled();
});

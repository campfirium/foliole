import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import type { NativeReadingResumeContext } from '../../../lib/platform/nativeReadingProgressContract';
import type { EditorScrollEvent } from '../../features/editor/adapters/EditorAdapter';
import { getRuntimeInvoke } from '../../shared/platform/runtimeInvoke';
import { createMockEditorAdapter } from '../../test/editorAdapterTestSupport';

import { useActiveNodeReadingPositionRestore } from './appControllerNavigationReadingPosition';
import { createReadingPositionHandlers } from './appControllerReadingPosition';
import { requestReadingPositionApply } from './readingPositionRequests';
import type { useAppRuntime } from './useAppRuntime';
import { useReadingProgressSync } from './useReadingProgressSync';

vi.mock('../../shared/platform/runtimeInvoke', () => ({ getRuntimeInvoke: vi.fn() }));

function createReader() {
  const listeners = new Set<(event: EditorScrollEvent) => void>();
  let position = 100;
  const editor = createMockEditorAdapter({
    getScrollTop: () => position,
    getSelection: () => ({ from: 0, to: 0 }),
    getPrimaryVisiblePosition: () => position,
    isPositionNearViewportRatio: () => true,
    onScroll(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  });
  const runtime = {
    editorRef: { current: editor },
    bumpReadingPositionRequest: vi.fn(),
    readingResumeContextRef: { current: null },
    readingResumeMovedNodeIdRef: { current: null },
    readingPositionRef: { current: { nodeId: null, selection: null } },
    readingPositionRestoreCommandRef: { current: { nodeId: null, command: null } },
    readingPositionRestoreCommandSeqRef: { current: 0 },
    readingPositionSyncRef: { current: { nodeId: null, state: null } }
  } as unknown as ReturnType<typeof useAppRuntime>;
  return {
    runtime,
    scroll() {
      position = 120;
      listeners.forEach(listener => listener({ userInitiated: true }));
    }
  };
}

it('publishes a small scroll without jumping to the late shared position when the old line is still visible', async () => {
  const nodeId = 'article';
  const shared = { nodeId, offset: 5000, clock: {}, contentHash: 'a'.repeat(64), libraryEpoch: 'library' };
  let finish!: (context: NativeReadingResumeContext) => void;
  const lookup = new Promise<NativeReadingResumeContext>(resolve => { finish = resolve; });
  const invoke = vi.fn().mockImplementation((command: string) =>
    command === 'load_reading_resume' ? lookup : Promise.resolve(true));
  vi.mocked(getRuntimeInvoke).mockReturnValue(invoke);
  const { runtime, scroll } = createReader();
  const moved = runtime.readingResumeMovedNodeIdRef;
  const views = { [nodeId]: { scrollTop: 100, readingOffset: 100, selection: null } };
  requestReadingPositionApply({
    runtime, nodeId, reason: 'node-navigation', selection: { from: 100, to: 100 }, targetViewportMode: 'reading-position'
  });
  renderHook(() => {
    useActiveNodeReadingPositionRestore(runtime, nodeId, views, true);
    useReadingProgressSync({
      activeNodeId: nodeId, editorRef: runtime.editorRef, isWorkspaceHydrated: true,
      isImmersiveMode: false, isViewingTrashNode: false, nodeViewById: views, setNodeViewState: vi.fn(),
      getReadingPositionSyncState: () => runtime.readingPositionSyncRef.current.state,
      getReadingResumeContext: () => runtime.readingResumeContextRef.current,
      onUserScroll: id => { moved.current = id; },
      takeReadingResumeMovement: id => {
        if (moved.current !== id) return false;
        moved.current = null;
        return true;
      }
    });
  });
  const handlers = createReadingPositionHandlers({ runtime, ws: { activeNodeId: nodeId } } as never);
  handlers.completeApplyingReadingPosition(
    'editor-restore-selection-settled', { from: 100, to: 100 }, handlers.getReadingPositionRestoreCommand()?.commandId
  );
  expect(handlers.getReadingPositionRestoreCommand()).toBeNull();
  scroll();
  await act(async () => finish(shared));

  expect(invoke).toHaveBeenCalledWith('save_reading_progress', expect.objectContaining({
    readingResume: shared, nodeViewStates: [expect.objectContaining({ nodeId, readingOffset: 120 })]
  }));
  expect(runtime.readingPositionRestoreCommandRef.current.command).toBeNull();
});

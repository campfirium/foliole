import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import { setConnectedEditorAdapter } from '../../features/editor/adapters/editorAdapterConnection';

import { useImmersiveReadingMode } from './useImmersiveReadingMode';
import { buildProps, mountViewportHost } from './useImmersiveReadingMode.scrollSync.testSupport';

// The editor mounts after the layout rendered, and attaching it does not re-render the layout.
it('follows manual scrolling in an editor that attached or was replaced without a re-render', () => {
  mountViewportHost();
  const first = buildProps();
  const second = buildProps();
  const connection: { current: EditorAdapter | null } = { current: null };
  const props = { ...first.props, editorAdapterRef: connection };
  renderHook(() => useImmersiveReadingMode(props));

  for (const [built, position, paragraph] of [
    [first, 7, { from: 7, to: 11 }],
    [second, 0, { from: 0, to: 5 }]
  ] as const) {
    act(() => setConnectedEditorAdapter(connection, built.adapter as unknown as EditorAdapter));
    vi.mocked(built.adapter.getPrimaryVisiblePosition).mockReturnValue(position);
    vi.mocked(built.adapter.setParagraphMarker).mockClear();

    act(() => {
      built.triggerScroll();
    });

    expect(built.adapter.setParagraphMarker).toHaveBeenCalledWith(paragraph);
  }
});

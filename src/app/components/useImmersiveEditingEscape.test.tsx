import { fireEvent, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { onWindowPriorityEscape } from '../../shared/platform/keyboard';

import { useImmersiveEditingEscape } from './useImmersiveEditingEscape';

it('leaves reading-mode editing ahead of the editor blur registered before it', () => {
  const editorBlur = vi.fn();
  const unlisten = onWindowPriorityEscape(editorBlur);
  const setIsImmersiveEditing = vi.fn();
  renderHook(() => useImmersiveEditingEscape(
    { editorAdapterRef: { current: null }, isImmersiveMode: true }, true, setIsImmersiveEditing
  ));

  fireEvent.keyDown(window, { key: 'Escape' });

  expect(setIsImmersiveEditing).toHaveBeenCalledWith(false);
  expect(editorBlur).not.toHaveBeenCalled();
  unlisten();
});

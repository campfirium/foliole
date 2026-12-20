import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { CLOZE_REVEAL_CHANGE_EVENT } from '../features/editor/model/clozeRevealChange';
import { IMAGE_CLOZE_PRESENTATION_CHANGE_EVENT } from '../features/image-cloze/model/imageClozePresentation';
import type { ClozeAnswerPlacement } from '../features/image-cloze/model/inPlaceClozeReveal';

import { useCompanionImageClozePresentation } from './useCompanionImageClozePresentation';

const locator = { attachmentId: 'a'.repeat(64), height: 0.2, width: 0.3, x: 0.1, y: 0.2 };

it.each([
  ['opens only the mask of an image card', { id: 'cloze-1', kind: 'cloze', locator }, 1],
  ['leaves a card without an image cloze alone', null, 0]
])('%s when its answer is shown', (_name, anchorLink, reveals) => {
  const node = { anchorLink, content: '', id: 'item-1', kind: 'item', parentNodeId: null };
  const snapshot = { nodesById: { 'item-1': node }, trashedNodeIds: [] } as unknown as WorkspaceSnapshot;
  const hook = renderHook(({ revealed }) => useCompanionImageClozePresentation(snapshot, 'item-1', revealed), { initialProps: { revealed: 'covered' as ClozeAnswerPlacement } });
  const redraw = vi.fn();
  const reveal = vi.fn();
  window.addEventListener(IMAGE_CLOZE_PRESENTATION_CHANGE_EVENT, redraw);
  window.addEventListener(CLOZE_REVEAL_CHANGE_EVENT, reveal);
  act(() => hook.rerender({ revealed: 'open' }));
  window.removeEventListener(IMAGE_CLOZE_PRESENTATION_CHANGE_EVENT, redraw);
  window.removeEventListener(CLOZE_REVEAL_CHANGE_EVENT, reveal);
  expect(reveal).toHaveBeenCalledTimes(reveals);
  expect(redraw.mock.calls.filter(([event]) => (event as CustomEvent<{ editorNodeId: string }>).detail.editorNodeId === 'item-1')).toEqual([]);
});

import type { EditorView } from '@codemirror/view';
import { expect, it } from 'vitest';

import { resolvePositionViewportTop } from './codeMirrorEditorSelectionAlignment';
import { resolvePositionClientRect } from './codeMirrorPositionClientRect';

const EMPTY = { bottom: 0, left: 0, right: 0, top: 0 };

function buildView(coords: typeof EMPTY | null) {
  return {
    contentDOM: { getBoundingClientRect: () => ({ left: 40 }) },
    coordsAtPos: () => coords,
    documentTop: -200,
    lineBlockAt: () => ({ height: 120, top: 900 })
  } as unknown as EditorView;
}

it('places a formula or image line by its line block when CodeMirror has no coordinates for it', () => {
  expect(resolvePositionClientRect(buildView(EMPTY), 230)).toMatchObject({ bottom: 820, left: 40, top: 700 });
  expect(resolvePositionViewportTop(buildView(EMPTY), 230)?.viewportTop).toBe(700);
});

it('keeps real coordinates and unrendered positions as CodeMirror reports them', () => {
  const real = { bottom: 130, left: 40, right: 40, top: 100 };
  expect(resolvePositionClientRect(buildView(real), 230)).toMatchObject(real);
  expect(resolvePositionClientRect(buildView(null), 230)).toBeNull();
});

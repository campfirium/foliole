import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, expect, it, vi } from 'vitest';

import { canStabilizeCodeMirrorTextSize, stabilizeCodeMirrorTextSize } from './codeMirrorStableTextSize';

let view: EditorView | null = null;

afterEach(() => {
  vi.restoreAllMocks();
  view?.destroy();
  view = null;
});

it('measures the standard line height on a bare line, not on a short paragraph that happens to be drawn', () => {
  view = new EditorView({ parent: document.body, state: EditorState.create({ doc: 'Share' }) });
  expect(canStabilizeCodeMirrorTextSize(view)).toBe(true);
  const paragraph = view.contentDOM.querySelector('.cm-line')!;
  const box = (height: number) => ({ bottom: height, height, left: 0, right: 40, top: 0, width: 40, x: 0, y: 0, toJSON: () => ({}) });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return box(this === paragraph ? 50 : 28);
  });
  Range.prototype.getClientRects = () => [box(20)] as unknown as DOMRectList;
  const { docView } = view as unknown as { docView: { measureTextSize: () => { lineHeight: number } } };
  expect(docView.measureTextSize().lineHeight).toBe(50);

  stabilizeCodeMirrorTextSize(view);

  expect(docView.measureTextSize().lineHeight).toBe(28);
  expect(view.contentDOM.querySelectorAll('.cm-line')).toHaveLength(1);
});

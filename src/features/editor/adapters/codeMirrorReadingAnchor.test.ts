import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, expect, it, vi } from 'vitest';

import { holdReadingPosition, notifyEditorBlockResized } from './codeMirrorReadingAnchor';

let view: EditorView | null = null;

afterEach(() => {
  view?.destroy();
  view = null;
  document.body.innerHTML = '';
});

function mount() {
  view = new EditorView({ parent: document.body, state: EditorState.create({ doc: 'one\ntwo\nthree' }) });
  // jsdom has no text geometry.
  vi.spyOn(view, 'coordsAtPos').mockReturnValue(null);
  holdReadingPosition(view, 4);
  return vi.spyOn(view, 'dispatch');
}

it('realigns after a block changes height, without dispatching inside the notification', async () => {
  const dispatch = mount();

  notifyEditorBlockResized(view!.dom);
  expect(dispatch).not.toHaveBeenCalled();
  await Promise.resolve();

  expect(dispatch).toHaveBeenCalled();
});

it('lets go once the reader acts anywhere in the window', async () => {
  const dispatch = mount();

  document.body.dispatchEvent(new Event('wheel', { bubbles: true }));
  notifyEditorBlockResized(view!.dom);
  await Promise.resolve();

  expect(dispatch).not.toHaveBeenCalled();
});

import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, expect, it } from 'vitest';

import { canForceCodeMirrorContentMeasure } from './codeMirrorMountRemeasure';

let view: EditorView | null = null;

afterEach(() => {
  view?.destroy();
  view = null;
});

it('still finds the CodeMirror flag that lets a new editor replace estimated heights of hidden lines', () => {
  view = new EditorView({ parent: document.body, state: EditorState.create({ doc: '---\ntitle: A\n---\n# A\n\nBody' }) });
  expect(canForceCodeMirrorContentMeasure(view)).toBe(true);
});

import { Compartment, EditorState } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';
import { expect, it } from 'vitest';

import { collectImageMatches } from '../model/markdownImageMatches';

import { createReadOnlyExtensions } from './codeMirrorEditorAdapterSupport';
import { addImageDecorations } from './liveMarkdownInlineDecorations';

it('offers focus and crop on an image first drawn while the editor was read-only', () => {
  const doc = `![Cover](asset://${'a'.repeat(64)}.png)`;
  const ranges: Parameters<typeof addImageDecorations>[0] = [];
  addImageDecorations(ranges, collectImageMatches(0, doc), false, 'topic-1');
  const readOnly = new Compartment();
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      extensions: [readOnly.of(createReadOnlyExtensions(true)), EditorView.decorations.of(Decoration.set(ranges))]
    })
  });

  view.dispatch({ effects: readOnly.reconfigure(createReadOnlyExtensions(false)) });

  const widget = view.dom.querySelector<HTMLElement>('.cm-md-image-widget')!;
  expect(widget.dataset.mdImageFocusEditable).toBe('true');
  expect(widget.dataset.mdImageCropEditable).toBe('true');
  view.destroy();
});

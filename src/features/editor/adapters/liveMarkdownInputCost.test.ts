import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, expect, it, vi } from 'vitest';

import { folioleMarkdownLanguageExtensions, folioleMarkdownParser } from '../model/folioleMarkdownParser';

import { markdownLinePlugin } from './liveMarkdownLinePlugin';
import { editedMathRangeField } from './liveMarkdownMathEditState';
import { protectCollapsedMathDeletion } from './liveMarkdownMathProtection';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it.each(['Price $5', 'Formula $x$', '![Photo](https://example.org/photo.png)'])(
  'types ordinary prose without parsing the entire document again near %s',
  (prefix) => {
    const doc = prefix + '\n\nLead\n\n' + 'Another paragraph.\n\n'.repeat(500);
    const view = new EditorView({
      doc,
      parent: document.body,
      extensions: [
        markdown({ base: markdownLanguage, extensions: folioleMarkdownLanguageExtensions }),
        editedMathRangeField,
        protectCollapsedMathDeletion,
        markdownLinePlugin
      ]
    });
    try {
      if (prefix.startsWith('!')) expect(view.dom.querySelector('.cm-md-image-widget')).toBeTruthy();
      const parse = vi.spyOn(folioleMarkdownParser, 'parse');
      for (const insert of ['a', '文', 'b']) {
        const from = prefix.length + 3;
        view.dispatch({ changes: { from, insert }, selection: { anchor: from + insert.length } });
      }
      expect(view.state.doc.sliceString(prefix.length + 2, prefix.length + 9)).toBe('Lb文aead');
      expect(parse.mock.calls.filter(([input]) => input.length >= doc.length)).toHaveLength(0);
    } finally {
      view.destroy();
    }
  }
);

it.each(['$$\nx\n  $$  ', '\\[\nx\n  \\]  '])('protects the entire closing line of %s', (block) => {
  const state = EditorState.create({
    doc: block + '\nTail',
    selection: { anchor: block.length },
    extensions: [protectCollapsedMathDeletion]
  });
  const from = block.length;
  expect(state.update({ changes: { from, insert: 'x' } }).docChanged).toBe(false);
  expect(state.update({ changes: { from, to: from + 1 } }).docChanged).toBe(false);
  expect(state.update({ changes: { from, insert: '\n' } }).docChanged).toBe(true);
});

it('keeps repeated image actions bound to their own source after successive insertions', () => {
  const image = '![Photo](https://example.org/photo.png)';
  const doc = ['Lead', image, 'Middle', image, 'Tail'].join('\n\n');
  const view = new EditorView({
    doc,
    parent: document.body,
    extensions: [markdown({ base: markdownLanguage, extensions: folioleMarkdownLanguageExtensions }), markdownLinePlugin]
  });
  try {
    const widgets = view.contentDOM.querySelectorAll<HTMLElement>('.cm-md-image-widget');
    expect(widgets).toHaveLength(2);
    for (const word of ['Middle', 'Lead', 'Tail', 'Middle']) {
      const from = view.state.doc.toString().indexOf(word);
      view.dispatch({ changes: { from, insert: '文字' } });
      const text = view.state.doc.toString();
      const positions = [text.indexOf(image), text.lastIndexOf(image)];
      widgets.forEach((widget, index) => {
        expect(widget.isConnected).toBe(true);
        expect(widget.dataset.mdImageFrom).toBe(String(positions[index]));
        expect(widget.dataset.mdImageTo).toBe(String(positions[index]! + image.length));
      });
    }
  } finally {
    view.destroy();
  }
});

it.each(['$x$', '\\(x\\)'])('guards a complete %s deletion in a multi-change edit', (formula) => {
  const state = EditorState.create({
    doc: 'Lead ' + formula + ' tail',
    extensions: [protectCollapsedMathDeletion]
  });
  const changes = [{ from: 0, insert: 'A' }, { from: 5, to: 5 + formula.length }];
  expect(state.update({ changes }).docChanged).toBe(false);
  expect(state.update({ changes: { from: 1, to: 2 } }).docChanged).toBe(true);
});

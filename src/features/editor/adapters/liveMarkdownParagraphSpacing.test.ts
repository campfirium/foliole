import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../shared/platform/runtimeInvoke', () => ({
  getRuntimeInvoke: vi.fn(() => null)
}));

vi.mock('../../../shared/platform/bridge', () => ({
  openExternalUrl: vi.fn()
}));

import { CodeMirrorEditorAdapter } from './CodeMirrorEditorAdapter';

if (!Range.prototype.getClientRects) {
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [] });
}

afterEach(() => {
  document.body.innerHTML = '';
});

function openEditor(initialContent: string) {
  const host = document.createElement('div');
  document.body.append(host);
  const adapter = new CodeMirrorEditorAdapter(host, { initialContent });
  const view = EditorView.findFromDOM(host.querySelector<HTMLElement>('.cm-editor')!)!;
  view.focus();
  return { adapter, host, view };
}

function type(view: EditorView, text: string) {
  const from = view.state.selection.main.head;
  view.dispatch({ changes: { from, insert: text }, selection: { anchor: from + text.length }, userEvent: 'input.type' });
}

function unspacedLines(host: HTMLElement) {
  return Array.from(host.querySelectorAll('.cm-line'))
    .filter((line) => !line.classList.contains('cm-line-paragraph'))
    .map((line) => line.textContent);
}

describe('paragraph spacing while typing', () => {
  it('spaces a new line the same before and after text is written on it', () => {
    const { adapter, host, view } = openEditor('First');
    view.dispatch({ selection: { anchor: view.state.doc.length } });

    for (const text of ['\n', 'S', 'econd', '\n', 'T']) {
      type(view, text);
      expect(unspacedLines(host)).toEqual([]);
    }
    adapter.destroy();
  });

  it('spaces an empty line between paragraphs the same when it is written on and cleared', () => {
    const { adapter, host, view } = openEditor('First\n\nThird');
    expect(unspacedLines(host)).toEqual([]);

    view.dispatch({ selection: { anchor: 6 } });
    type(view, 'Second');
    expect(unspacedLines(host)).toEqual([]);
    view.dispatch({ changes: { from: 6, to: 12 }, userEvent: 'delete' });
    expect(unspacedLines(host)).toEqual([]);
    type(view, 'S');
    expect(unspacedLines(host)).toEqual([]);
    adapter.destroy();
  });
});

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

/** How tall each line is drawn: a full line, one whose spacing is left to the gap below it, or that gap. */
function lineShapes(host: HTMLElement) {
  return Array.from(host.querySelectorAll('.cm-line')).map((line) =>
    line.classList.contains('cm-line-paragraph-gap') ? 'gap'
      : line.classList.contains('cm-line-before-gap') ? 'joined' : 'line');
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

  it('gives a line full height as soon as the space between two paragraphs is written on', () => {
    const { adapter, host, view } = openEditor('First\n\nThird');
    expect(lineShapes(host)).toEqual(['joined', 'gap', 'line']);

    view.dispatch({ selection: { anchor: 6 } });
    type(view, 'S');
    expect(lineShapes(host)).toEqual(['line', 'line', 'line']);
    view.dispatch({ changes: { from: 6, to: 7 }, userEvent: 'delete' });
    expect(lineShapes(host)).toEqual(['joined', 'gap', 'line']);
    adapter.destroy();
  });

  it.each([
    ['one Enter between paragraphs', 'First\n\nThird', '\n'],
    ['two Enters between paragraphs', 'First\n\nThird', '\n\n'],
    ['one Enter at the end', 'First', '\n'],
    ['two Enters at the end', 'First', '\n\n']
  ])('keeps every line as it is when a new paragraph starts after %s', (_name, content, enters) => {
    const { adapter, host, view } = openEditor(content);
    view.dispatch({ selection: { anchor: 5 } });
    type(view, enters);
    const before = lineShapes(host);
    type(view, 'S');
    expect(lineShapes(host)).toEqual(before);
    type(view, 'econd');
    expect(lineShapes(host)).toEqual(before);
    adapter.destroy();
  });
});

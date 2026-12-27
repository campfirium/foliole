import { EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';
import { afterEach, expect, it, vi } from 'vitest';

import { lineTextMarks } from './codeMirrorLineText';

const views: EditorView[] = [];
const originalClientRects = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');

afterEach(() => {
  vi.restoreAllMocks();
  if (originalClientRects) Object.defineProperty(Range.prototype, 'getClientRects', originalClientRects);
  else Reflect.deleteProperty(Range.prototype, 'getClientRects');
  views.splice(0).forEach((view) => view.destroy());
});

function createView(doc: string, extensions: Extension) {
  const view = new EditorView({ parent: document.body, state: EditorState.create({ doc, extensions }) });
  views.push(view);
  return view;
}

const box = (height: number) => new DOMRect(0, 0, 40, height);

function standardLineHeight(view: EditorView) {
  const paragraph = view.contentDOM.querySelector('.cm-line')!;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return box(this === paragraph ? 50 : 28);
  });
  Range.prototype.getClientRects = () => [box(20)] as unknown as DOMRectList;
  return (view as unknown as { docView: { measureTextSize: () => { lineHeight: number } } }).docView.measureTextSize().lineHeight;
}

it('keeps CodeMirror from taking its standard line height from a short paragraph that happens to be drawn', () => {
  expect(standardLineHeight(createView('Share', []))).toBe(50);
  expect(standardLineHeight(createView('Share', lineTextMarks))).toBe(28);
});

it('wraps each line once, outside its formatting', () => {
  const bold = EditorView.decorations.of(Decoration.set(Decoration.mark({ class: 'bold' }).range(4, 8)));
  const view = createView('One bold word', [bold, lineTextMarks]);
  expect(view.contentDOM.querySelectorAll('.cm-line-text')).toHaveLength(1);
  expect(view.contentDOM.querySelector('.cm-line-text > .bold')?.textContent).toBe('bold');
});

it('wraps new text as it is typed and leaves empty lines alone', () => {
  const view = createView('One\n\nThree', lineTextMarks);
  const wrapped = () => Array.from(view.contentDOM.querySelectorAll('.cm-line-text'), (element) => element.textContent);
  expect(wrapped()).toEqual(['One', 'Three']);
  view.dispatch({ changes: { from: 4, insert: 'Two' } });
  expect(wrapped()).toEqual(['One', 'Two', 'Three']);
});

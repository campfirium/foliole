import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { FormulaClozePresentationRegion } from '../../formula-cloze/model/formulaCloze';
import { registerFormulaClozeEditorPresentation, unregisterFormulaClozeEditorPresentation } from '../../formula-cloze/model/formulaClozePresentation';
import { registerImageClozeEditorPresentation, unregisterImageClozeEditorPresentation } from '../../image-cloze/model/imageClozePresentation';
import { listQuestionImageKeys } from '../../image-cloze/model/inPlaceClozeReveal';

import { CodeMirrorEditorAdapter } from './CodeMirrorEditorAdapter';

const hash = 'a'.repeat(64);
const image = `![Cover](asset://${hash}.png)`;
const formula = '$$\nE=mc^2\n$$';
const nodeId = 'node-1::answer';
let adapter: CodeMirrorEditorAdapter | null = null;

function openAnswer(content: string) {
  const masks = { canCreate: false, hiddenRegionIds: [], outlinedRegionIds: [] };
  registerImageClozeEditorPresentation(nodeId, { ...masks, regions: [], repeatedImageKeys: listQuestionImageKeys(image, hash) });
  if (content.startsWith('$$')) {
    unregisterImageClozeEditorPresentation(nodeId);
    registerFormulaClozeEditorPresentation(nodeId, { ...masks, omitsRepeatedFormula: true, matchByFormulaText: true,
      regions: [{ display: 'block', formulaSource: formula, id: 'f', occurrenceKey: 'block:0:12:E=mc^2' } as FormulaClozePresentationRegion] });
  }
  const host = document.createElement('div');
  document.body.append(host);
  adapter = new CodeMirrorEditorAdapter(host, { initialContent: content, initialNodeId: nodeId } as never);
  adapter.setNodeId(nodeId);
  const view = EditorView.findFromDOM(host.querySelector<HTMLElement>('.cm-editor')!)!;
  return { host, view };
}

function type(view: EditorView, text: string, at = view.state.selection.main.head, userEvent = 'input.type') {
  view.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length }, userEvent });
}

afterEach(() => {
  adapter?.destroy();
  adapter = null;
  unregisterImageClozeEditorPresentation(nodeId);
  unregisterFormulaClozeEditorPresentation(nodeId);
  document.body.replaceChildren();
});

describe.each([['image', image, '.cm-md-image-widget'], ['formula', formula, '.cm-md-math-widget-block']])('repeated %s', (_name, visual, widget) => {
  it('is left out of the answer area while the saved text keeps it', () => {
    const { host, view } = openAnswer(`${visual}\n\nParis`);
    expect(host.querySelector(widget)).toBeNull();
    expect(view.contentDOM.textContent).toBe('Paris');
    expect(view.contentDOM.querySelectorAll('.cm-line')).toHaveLength(1);
    expect(view.state.doc.toString()).toBe(`${visual}\n\nParis`);
  });

  it('lets the user write below it in an otherwise empty answer', () => {
    const { view } = openAnswer(visual);
    expect(view.contentDOM.textContent).toBe('');
    type(view, '巴', 0);
    type(view, '黎');
    expect(view.state.doc.toString()).toBe(`${visual}\n\n巴黎`);
    expect(view.contentDOM.textContent).toBe('巴黎');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });

  it('separates input method text only once it is final', () => {
    vi.useFakeTimers();
    const { view } = openAnswer(visual);
    view.contentDOM.dispatchEvent(new CompositionEvent('compositionstart'));
    type(view, 'ni', visual.length, 'input.type.compose.start');
    vi.advanceTimersByTime(500);
    expect(view.state.doc.toString()).toBe(`${visual}ni`);
    view.dispatch({ changes: { from: visual.length, to: visual.length + 2, insert: '你好' }, selection: { anchor: visual.length + 2 }, userEvent: 'input.type.compose' });
    expect(view.contentDOM.textContent).toBe('你好');
    view.contentDOM.dispatchEvent(new CompositionEvent('compositionend'));
    vi.advanceTimersByTime(500);
    expect(view.state.doc.toString()).toBe(`${visual}\n\n你好`);
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    vi.useRealTimers();
  });

  it('is not changed by entering and leaving the answer area', async () => {
    const { view } = openAnswer(`${visual}\nParis`);
    view.focus();
    view.contentDOM.blur();
    view.contentDOM.dispatchEvent(new CompositionEvent('compositionstart'));
    view.contentDOM.dispatchEvent(new CompositionEvent('compositionend'));
    await new Promise(resolve => { setTimeout(resolve, 100); });
    expect(view.state.doc.toString()).toBe(`${visual}\nParis`);
  });

  it('survives deleting or replacing everything in the answer area', () => {
    const { view } = openAnswer(`${visual}\n\nParis`);
    const start = visual.length + 2;
    view.dispatch({ changes: { from: 0, to: start }, userEvent: 'delete.backward' });
    expect(view.state.doc.toString()).toBe(`${visual}\n\nParis`);
    view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    expect(view.state.selection.main.from).toBe(start);
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'Rome' }, userEvent: 'input.paste' });
    expect(view.state.doc.toString()).toBe(`${visual}\n\nRome`);
    view.dispatch({ changes: { from: start, to: view.state.doc.length }, userEvent: 'delete.selection' });
    expect(view.state.doc.toString()).toBe(`${visual}\n\n`);
    expect(view.contentDOM.textContent).toBe('');
  });
});

it('shows the image again once the question no longer does', () => {
  const { view } = openAnswer(`${image}\n\nParis`);
  registerImageClozeEditorPresentation(nodeId, { canCreate: false, hiddenRegionIds: [], outlinedRegionIds: [], regions: [] });
  adapter!.refreshImageClozePresentation?.();
  expect(view.contentDOM.querySelector('.cm-md-image-widget')).not.toBeNull();
});

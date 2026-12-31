import { EditorView } from '@codemirror/view';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CodeMirrorEditorAdapter } from '../../../features/editor/adapters/CodeMirrorEditorAdapter';

import { StructureBoard } from './StructureBoard';
import { followEditorCaret, followEditorStructure } from './structureViewEditor';
import { closeStructureView, openStructureView, setStructureEditing, setStructureTextVisible, setStructureWindowWidth, useStructureViewStore } from './structureViewStore';

vi.stubGlobal('ResizeObserver', class { disconnect() {} observe() {} });

const CONTENT = '## Chapter\n\n### First\n\nBody\n\n### Second\n\nMore';
const scrollIntoView = vi.fn();
let adapter: CodeMirrorEditorAdapter;
let unfollow: () => void;

beforeEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView;
  const host = document.createElement('div');
  document.body.append(host);
  adapter = new CodeMirrorEditorAdapter(host, { initialContent: CONTENT, nodeId: 'topic', onChange: () => undefined });
  openStructureView('topic');
  setStructureWindowWidth(1500);
  setStructureTextVisible(true);
  unfollow = followEditorStructure(adapter);
  render(<StrictMode><StructureBoard connection={{ current: adapter }} /></StrictMode>);
  scrollIntoView.mockClear();
});
afterEach(() => { act(closeStructureView); unfollow(); adapter.destroy(); });

const card = (title: string) => screen.getByRole('heading', { level: 3, name: title }).closest<HTMLElement>('.structure-card')!;

it('edits a section in its card while the text is open, and brings the text to it', () => {
  fireEvent.click(card('Second'));
  expect(document.querySelector('.structure-editor .cm-content')).toHaveFocus();
  expect(adapter.getSelection().from).toBe(CONTENT.indexOf('Second') + 'Second'.length);
});

it('puts the caret where the card was clicked, and at the end when it was opened from the keyboard', () => {
  const posAtCoords = vi.spyOn(EditorView.prototype, 'posAtCoords').mockReturnValue(3);
  const caret = () => EditorView.findFromDOM(document.querySelector<HTMLElement>('.structure-editor .cm-content')!)!.state;
  fireEvent.click(card('Second'), { clientX: 40, clientY: 60 });
  expect(posAtCoords).toHaveBeenCalledWith({ x: 40, y: 60 }, false);
  expect(caret().selection.main.head).toBe(3);
  posAtCoords.mockReturnValue(1);
  act(() => setStructureEditing(null));
  const body = card('First').querySelector('.structure-card-lead')!.firstChild!;
  document.caretPositionFromPoint = () => ({ getClientRect: () => null, offset: 1, offsetNode: body });
  fireEvent.click(card('First'));
  expect(caret().sliceDoc(caret().selection.main.head)).toBe('ody');
  Reflect.deleteProperty(document, 'caretPositionFromPoint');
  posAtCoords.mockRestore();
  act(() => setStructureEditing(null));
  fireEvent.keyDown(card('First'), { key: 'Enter' });
  expect(caret().selection.main.head).toBe(caret().doc.length);
});

it.each([false, true])('stays in the section on Tab while no text is shown beside it (shift=%s)', shiftKey => {
  act(() => setStructureTextVisible(false));
  fireEvent.click(card('Second'));
  const content = document.querySelector<HTMLElement>('.structure-editor .cm-content')!;
  expect(fireEvent.keyDown(content, { key: 'Tab', shiftKey })).toBe(false);
  expect(content).toHaveFocus();
  expect(useStructureViewStore.getState().editing).not.toBeNull();
});

it('lines a section out of view up with the top when the caret in the text reaches it, and leaves one in view alone', () => {
  const box = vi.spyOn(card('Second'), 'getBoundingClientRect');
  const place = (title: string) => act(() => {
    const at = CONTENT.indexOf(title);
    adapter.setSelection({ from: at, to: at });
    followEditorCaret({ current: adapter });
  });
  box.mockReturnValue(new DOMRect(0, 900, 100, 100));
  place('Second');
  expect(scrollIntoView.mock.contexts).toEqual([card('Second')]);
  expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  place('First');
  scrollIntoView.mockClear();
  box.mockReturnValue(new DOMRect(0, 0, 100, 0));
  place('Second');
  expect(useStructureViewStore.getState().currentId).toBe(card('Second').dataset.structureId);
  expect(scrollIntoView).not.toHaveBeenCalled();
});

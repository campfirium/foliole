import { EditorView } from '@codemirror/view';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CodeMirrorEditorAdapter } from '../../../features/editor/adapters/CodeMirrorEditorAdapter';

import { StructureBoard } from './StructureBoard';
import { listenForStructureSwitch } from './structureTabSwitch';
import { followEditorStructure } from './structureViewEditor';
import { closeStructureView, openStructureView, setStructureTextVisible, setStructureWindowWidth, toggleAllStructureFolds, useStructureViewStore } from './structureViewStore';

vi.stubGlobal('ResizeObserver', class { disconnect() {} observe() {} });

Range.prototype.getClientRects = () => [] as unknown as DOMRectList;

const CONTENT = '# Article\n\n## Chapter\n\nOpening words\n\n### First\n\nBody words\n\n- item\n\n### Second\n\nMore words\n\n## Bare\n\n### Last\n\nEnd\n';
let adapter: CodeMirrorEditorAdapter;
let host: HTMLElement;
let stop: () => void;

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  host = document.createElement('div');
  host.dataset.workspaceDocumentFocusTarget = '';
  document.body.append(host);
  adapter = new CodeMirrorEditorAdapter(host, { initialContent: CONTENT, nodeId: 'topic', onChange: () => undefined });
  openStructureView('topic');
  setStructureWindowWidth(1500);
  setStructureTextVisible(true);
  const unfollow = followEditorStructure(adapter);
  const unlisten = listenForStructureSwitch({ current: adapter });
  stop = () => { unfollow(); unlisten(); };
  render(<StructureBoard connection={{ current: adapter }} />);
});
afterEach(() => { act(closeStructureView); stop(); adapter.destroy(); host.remove(); });

const text = () => host.querySelector<HTMLElement>('.cm-content')!;
const section = () => document.querySelector<HTMLElement>('.structure-editor .cm-content')!;
const cardView = () => EditorView.findFromDOM(section())!;
const isOpen = () => useStructureViewStore.getState().editing !== null;
const after = (view: EditorView) => view.state.sliceDoc(view.state.selection.main.head);
const textAfter = () => adapter.getContent().slice(adapter.getSelection().from);
const tab = (target: HTMLElement, shiftKey = false) => fireEvent.keyDown(target, { key: 'Tab', shiftKey });

function pressInText(words: string, shiftKey = false) {
  const at = CONTENT.indexOf(words);
  act(() => { adapter.setSelection({ from: at, to: at }); text().focus(); });
  return tab(text(), shiftKey);
}

it.each([false, true])('goes from the text to the same words on the card and back (shift=%s)', async shiftKey => {
  expect(pressInText('words\n\n- item', shiftKey)).toBe(false);
  expect(section()).toHaveFocus();
  expect(after(cardView())).toBe('words\n\n- item');
  tab(section(), shiftKey);
  expect(isOpen()).toBe(false);
  expect(textAfter()).toBe(CONTENT.slice(CONTENT.indexOf('words\n\n- item')));
  expect(adapter.getContent()).toBe(CONTENT);
  await waitFor(() => expect(text()).toHaveFocus());
});

it('saves what was changed around the caret and still lands on the same words', () => {
  pressInText('words\n\n## Bare');
  const view = cardView();
  act(() => view.dispatch({ changes: [{ from: 0, insert: '\n\n' }, { from: view.state.selection.main.head, insert: 'new ' }, { from: view.state.doc.length, insert: ' tail  \n\n' }] }));
  tab(section());
  expect(adapter.getContent()).toBe(CONTENT.replace('More words', 'More new words tail'));
  expect(textAfter()).toMatch(/^new words tail\n/);
});

it('goes between a chapter title and its card on the board, and keeps a changed title', () => {
  pressInText('apter');
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Edit title' });
  expect(input).toHaveFocus();
  expect(input.selectionStart).toBe(2);
  fireEvent.change(input, { target: { value: 'Big Chapter' } });
  input.setSelectionRange(4, 4);
  tab(input);
  expect(textAfter().startsWith('Chapter\n\nOpening')).toBe(true);
  expect(adapter.getContent()).toContain('## Big Chapter\n');
});

it('goes to the opening text of a chapter, and names it from there', () => {
  pressInText('words\n\n### First');
  expect(after(cardView())).toBe('words');
  const title = document.querySelector<HTMLTextAreaElement>('.structure-editor-title')!;
  act(() => title.focus());
  fireEvent.change(title, { target: { value: 'New name' } });
  title.setSelectionRange(4, 4);
  tab(title);
  expect(adapter.getContent()).toContain('### New name\n\nOpening words\n\n### First');
  expect(textAfter().startsWith('name\n\nOpening words')).toBe(true);
});

it('unfolds the chapter whose section it goes to', () => {
  act(toggleAllStructureFolds);
  expect(screen.queryByRole('heading', { level: 3, name: 'Second' })).toBeNull();
  pressInText('More');
  expect(screen.getByRole('heading', { level: 3, name: 'Second' })).toBeInTheDocument();
  expect(section()).toHaveFocus();
  expect(useStructureViewStore.getState().foldedIds.size).toBe(1);
});

it('indents a list on either side instead of leaving it', () => {
  pressInText('item');
  expect(isOpen()).toBe(false);
  expect(adapter.getContent()).toMatch(/\n\s+- item/);
  act(() => { adapter.setSelection({ from: CONTENT.indexOf('Body'), to: CONTENT.indexOf('Body') }); });
  tab(text());
  const view = cardView();
  act(() => view.dispatch({ selection: { anchor: view.state.doc.length } }));
  tab(section());
  expect(isOpen()).toBe(true);
});

it('stays in the text where the board has no card, and leaves Tab alone inside a field of the text', () => {
  pressInText('Article');
  expect(isOpen()).toBe(false);
  expect(text()).toHaveFocus();
  const field = document.createElement('input');
  host.append(field);
  expect(tab(field)).toBe(true);
});

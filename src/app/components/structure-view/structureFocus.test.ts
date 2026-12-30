import { undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CodeMirrorEditorAdapter } from '../../../features/editor/adapters/CodeMirrorEditorAdapter';

import { followEditorStructure, readCurrentStructure, revealStructureSection, toggleStructureFocus } from './structureViewEditor';
import { replaceStructureText } from './structureViewEdits';
import { closeStructureView, openStructureView, useStructureViewStore } from './structureViewStore';

vi.stubGlobal('ResizeObserver', class { disconnect() {} observe() {} });

const CONTENT = '---\nkey: value\n---\nLead\n\n## One\n\nBody one\n\n### Detail\n\n$$\nx^2\n$$\n\n![pic](a.png)\n\n## Two\n\nBody two';
const FOCUSED = CONTENT.slice(CONTENT.indexOf('## One'), CONTENT.indexOf('\n\n## Two'));
let adapter: CodeMirrorEditorAdapter;
let stop: () => void;
let view: EditorView;
const connection = () => ({ current: adapter });
const idOf = (text: string) => readCurrentStructure(adapter)!.sections.find(section => section.text === text)!.id;
const shown = () => {
  const range = adapter.getFocusedRange();
  return range && adapter.getContent().slice(range.from, range.to);
};
const focusOn = (text: string) => {
  revealStructureSection(connection(), idOf(text));
  toggleStructureFocus(connection());
};

beforeEach(() => {
  const host = document.createElement('div');
  document.body.append(host);
  adapter = new CodeMirrorEditorAdapter(host, { initialContent: CONTENT, nodeId: 'topic', onChange: () => undefined });
  view = EditorView.findFromDOM(host.querySelector('.cm-content')!)!;
  openStructureView('topic');
  stop = followEditorStructure(adapter);
});
afterEach(() => { stop(); closeStructureView(); adapter.destroy(); });

it('shows one section with what is below it, and the full text again', () => {
  focusOn('One');
  expect(shown()).toBe(FOCUSED);
  expect(view.contentDOM.textContent).not.toContain('Body two');
  expect(view.contentDOM.textContent).not.toContain('Lead');
  toggleStructureFocus(connection());
  expect(shown()).toBeNull();
  expect(view.contentDOM.textContent).toContain('Body two');
  expect(adapter.getContent()).toBe(CONTENT);
});

it('leaves properties above the opening text out of it', () => {
  adapter.setSelection({ from: CONTENT.indexOf('Lead'), to: CONTENT.indexOf('Lead') });
  focusOn('');
  expect(shown()).toBe('Lead');
});

it('keeps typing, deleting and select-all inside the section', () => {
  focusOn('One');
  const { from, to } = adapter.getFocusedRange()!;
  view.dispatch({ changes: { from: from - 1, to: from }, userEvent: 'delete.backward' });
  view.dispatch({ changes: { from: to, to: to + 1 }, userEvent: 'delete.forward' });
  expect(adapter.getContent()).toBe(CONTENT);
  view.dispatch({ selection: { anchor: 0, head: CONTENT.length } });
  expect(adapter.getSelection()).toEqual({ from, to });
  view.dispatch({ changes: { from: to, insert: '\nmore' }, userEvent: 'input.type' });
  expect(shown()).toBe(`${FOCUSED}\nmore`);
});

it('moves to another section picked from the board', () => {
  focusOn('One');
  revealStructureSection(connection(), idOf('Two'));
  expect(shown()).toBe('## Two\n\nBody two');
});

it('finds its section again after an edit elsewhere is made and undone', async () => {
  focusOn('Two');
  replaceStructureText(connection(), { id: idOf('Two'), scope: 'subtree' }, 'New two\n\n### Below');
  await Promise.resolve();
  expect(shown()).toBe('## Two\n\nNew two\n\n### Below');
  revealStructureSection(connection(), idOf('One'));
  undo(view);
  await Promise.resolve();
  expect(adapter.getContent()).toBe(CONTENT);
  expect(shown()).toBe(FOCUSED);
});

it('shows the full text when the section is gone, the body is replaced from outside, or the view closes', async () => {
  const focusedId = () => useStructureViewStore.getState().focusedId;
  focusOn('Detail');
  const { from, to } = adapter.getFocusedRange()!;
  adapter.applyStructureEdit({ changes: [{ from, to }], content: CONTENT.slice(0, from) + CONTENT.slice(to) });
  await Promise.resolve();
  expect([shown(), focusedId()]).toEqual([null, null]);
  focusOn('Two');
  adapter.setContent('## Other\n\nText');
  expect([shown(), focusedId()]).toEqual([null, null]);
  focusOn('Other');
  stop();
  expect(shown()).toBeNull();
});

import { EditorView } from '@codemirror/view';
import { afterEach, expect, it, vi } from 'vitest';

import { planSectionMove } from '../../structure-view/model/structureEdits';
import { readStructureOutline } from '../../structure-view/model/structureSections';
import { getEditorTextHistorySource } from '../model/editorNativeOperationHistory';
import { createEmptyEditorOperationHistory, getEditorOperationTopEntry, moveEditorOperationEntry, pushEditorOperationEntry } from '../model/editorOperationHistory';

import { CodeMirrorEditorAdapter } from './CodeMirrorEditorAdapter';
import type { EditorContentChangeMeta } from './EditorAdapter';

const adapters: CodeMirrorEditorAdapter[] = [];
afterEach(() => { adapters.splice(0).forEach(adapter => adapter.destroy()); document.body.replaceChildren(); });

function open(content: string) {
  let history = createEmptyEditorOperationHistory();
  const onChange = vi.fn<(content: string, meta?: EditorContentChangeMeta) => void>();
  const host = document.createElement('div');
  document.body.append(host);
  const adapter = new CodeMirrorEditorAdapter(host, { initialContent: content, nodeId: 'a', onChange,
    onDocumentInput: meta => { for (const input of meta.textTransactions ?? []) history = pushEditorOperationEntry(history, input); } });
  adapters.push(adapter);
  adapter.bindTextHistorySource?.(id => getEditorTextHistorySource(history, id));
  const outline = () => readStructureOutline(adapter.getContent(), adapter.outline.getSnapshot().items);
  return { adapter, onChange, outline, view: (adapter as unknown as { view: EditorView }).view,
    move(title: string, before: string | null, level: number) {
      const id = (text: string) => outline().sections.find(section => section.text === text)!.id;
      return adapter.applyStructureEdit(planSectionMove(outline(), id(title), before && id(before), level)!);
    },
    replay(mode: 'redo' | 'undo') {
      const entry = getEditorOperationTopEntry(history, 'a', mode);
      if (entry?.type !== 'text.edit') return false;
      const result = adapter.applyTextHistory(entry, mode);
      if (result) history = moveEditorOperationEntry(history, 'a', mode, result.nativeState);
      return Boolean(result);
    } };
}

const CONTENT = '## A\n\n**bold**\n\n$$\nx\n$$\n\n## B\n\n$$\ny\n$$\n\n**end**\n\n## C\n\ntext';

it('moves a section with formulas and bold edges as one undo step, and headings keep their identity', () => {
  const editor = open(CONTENT);
  const ids = new Map(editor.outline().sections.map(section => [section.text, section.id]));
  expect(editor.move('C', 'A', 3)).toBe(true);
  const moved = editor.adapter.getContent();
  expect(moved).toBe('### C\n\ntext\n\n## A\n\n**bold**\n\n$$\nx\n$$\n\n## B\n\n$$\ny\n$$\n\n**end**');
  const readIds = () => new Map(editor.outline().sections.map(section => [section.text, section.id]));
  expect(readIds()).toEqual(new Map([...ids].sort((a, b) => 'CAB'.indexOf(a[0]) - 'CAB'.indexOf(b[0]))));
  expect(editor.onChange).toHaveBeenLastCalledWith(moved, expect.objectContaining({ keptText: expect.any(Array), origin: 'structure' }));
  expect(editor.replay('undo')).toBe(true);
  expect(editor.adapter.getContent()).toBe(CONTENT);
  expect(readIds()).toEqual(ids);
  expect(editor.onChange).toHaveBeenLastCalledWith(CONTENT, expect.objectContaining({ keptText: expect.any(Array), origin: 'history' }));
  expect(editor.replay('redo')).toBe(true);
  expect(editor.adapter.getContent()).toBe(moved);
});

it('delivers waiting typing before the move and undoes them separately', () => {
  const editor = open(CONTENT);
  editor.view.dispatch({ changes: { from: CONTENT.length, insert: '!' }, userEvent: 'input.type' });
  expect(editor.move('C', 'A', 2)).toBe(true);
  expect(editor.onChange.mock.calls[0]![0]).toBe(`${CONTENT}!`);
  editor.replay('undo');
  expect(editor.adapter.getContent()).toBe(`${CONTENT}!`);
  editor.replay('undo');
  expect(editor.adapter.getContent()).toBe(CONTENT);
});

it('writes nothing when the result is not the planned text', () => {
  const editor = open(CONTENT);
  expect(editor.adapter.applyStructureEdit({ changes: [{ from: 0, insert: 'x' }], content: 'other' })).toBe(false);
  expect(editor.adapter.getContent()).toBe(CONTENT);
  expect(editor.onChange).not.toHaveBeenCalled();
});

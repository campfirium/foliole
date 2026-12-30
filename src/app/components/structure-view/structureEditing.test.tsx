import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CodeMirrorEditorAdapter } from '../../../features/editor/adapters/CodeMirrorEditorAdapter';

import { commitStructureDraft } from './structureDraft';
import { StructureReplaceDialog } from './StructureReplaceDialog';
import { StructureSectionEditor } from './StructureSectionEditor';
import { StructureTitleInput } from './StructureTitleInput';
import { readCurrentStructure } from './structureViewEditor';
import { closeStructureView, openStructureView, setStructureEditing, setStructureReplacing, useStructureViewStore } from './structureViewStore';

vi.stubGlobal('ResizeObserver', class { disconnect() {} observe() {} });

const CONTENT = '## Chapter\n\nOpening\n\n### First\n\nBody\n\n#### Detail\n\nDeep\n\n## Last\n\nEnd';
let adapter: CodeMirrorEditorAdapter;
const connection = () => ({ current: adapter });
const idOf = (text: string) => readCurrentStructure(adapter)!.sections.find(section => section.text === text)!.id;
const editing = () => useStructureViewStore.getState().editing;

beforeEach(() => {
  const host = document.createElement('div');
  document.body.append(host);
  adapter = new CodeMirrorEditorAdapter(host, { initialContent: CONTENT, nodeId: 'topic', onChange: () => undefined });
  openStructureView('topic');
});
afterEach(() => { act(closeStructureView); adapter.destroy(); });

function openTitle() {
  const id = idOf('Chapter');
  act(() => setStructureEditing({ caret: 0, id, kind: 'title' }));
  render(<StructureTitleInput caret={0} connection={connection()} id={id} title="Chapter" />);
  return screen.getByRole('textbox', { name: 'Edit title' });
}

it('writes a title on Enter, but not while an input method is composing, and keeps the old one when cleared', () => {
  const input = openTitle();
  fireEvent.change(input, { target: { value: 'New name' } });
  fireEvent.keyDown(input, { isComposing: true, key: 'Enter' });
  expect(adapter.getContent()).toBe(CONTENT);
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(adapter.getContent()).toBe(CONTENT.replace('Chapter', 'New name'));
  expect(editing()).toBeNull();
});

it('keeps the title it had when the field is left empty', () => {
  const input = openTitle();
  fireEvent.change(input, { target: { value: ' ' } });
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(adapter.getContent()).toBe(CONTENT);
  expect(editing()).toBeNull();
});

it('collects an open title before anything else saves the document', () => {
  fireEvent.change(openTitle(), { target: { value: 'Saved first' } });
  act(commitStructureDraft);
  expect(adapter.getContent()).toContain('## Saved first');
});

it.each([['a chapter opening', 'Chapter', true, 'Opening'], ['a section', 'First', false, 'Body']])(
  'writes %s back on Escape without touching what is below it', async (_name, title, isIntro, own) => {
    const { EditorView } = await import('@codemirror/view');
    render(<StructureSectionEditor connection={connection()} id={idOf(title)} isIntro={isIntro} width={400} />);
    const content = document.querySelector<HTMLElement>('.structure-editor .cm-content')!;
    const view = EditorView.findFromDOM(content)!;
    act(() => view.dispatch({ changes: { from: view.state.doc.length, insert: ' more' } }));
    expect(adapter.getContent()).toBe(CONTENT);
    fireEvent.keyDown(content, { key: 'Escape' });
    expect(adapter.getContent()).toBe(CONTENT.replace(own, `${own} more`));
  });

it('gives opening text a title, and changes nothing when the title line is left empty', () => {
  const open = () => render(<StructureSectionEditor connection={connection()} id={idOf('Chapter')} inTitle isIntro width={400} />);
  const first = open();
  const input = screen.getByRole('textbox', { name: 'Edit title' });
  expect(input).toHaveFocus();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(document.querySelector('.structure-editor .cm-content')).toHaveFocus();
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(adapter.getContent()).toBe(CONTENT);
  first.unmount();
  open();
  fireEvent.change(screen.getByRole('textbox', { name: 'Edit title' }), { target: { value: 'Why' } });
  act(commitStructureDraft);
  expect(adapter.getContent()).toBe(CONTENT.replace('Opening', '### Why\n\nOpening'));
});

it('replaces a section with everything below it and keeps its title when the new text has none', () => {
  render(<StructureReplaceDialog connection={connection()} />);
  act(() => setStructureReplacing({ draft: '', id: idOf('First'), scope: 'subtree' }));
  const confirm = screen.getByRole('button', { name: 'Replace' });
  expect(confirm).toBeDisabled();
  expect(screen.getByRole('textbox', { name: 'Current text' })).toHaveValue('First\n\nBody\n\nDetail\n\nDeep');
  fireEvent.change(screen.getByRole('textbox', { name: 'New text' }), { target: { value: 'Only text' } });
  fireEvent.click(confirm);
  expect(adapter.getContent()).toBe('## Chapter\n\nOpening\n\n### First\n\nOnly text\n\n## Last\n\nEnd');
  expect(screen.queryByRole('dialog')).toBeNull();
});

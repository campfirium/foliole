import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CodeMirrorEditorAdapter } from '../../../features/editor/adapters/CodeMirrorEditorAdapter';

import { StructureAideMessageSection, StructureAideReplaceButton, StructureAideSectionTag } from './StructureAideParts';
import { readReferencedSection, rememberAideSection, renameAideSectionTurn } from './structureAideSection';
import { StructureReplaceDialog } from './StructureReplaceDialog';
import { followEditorStructure, readCurrentStructure, revealStructureSection } from './structureViewEditor';
import { replaceStructureText } from './structureViewEdits';
import { closeStructureView, openStructureView } from './structureViewStore';

vi.stubGlobal('ResizeObserver', class { disconnect() {} observe() {} });

const CONTENT = '---\nkey: value\n---\nLead\n\n## Chapter\n\nOpening\n\n### First\n\nBody\n\n#### Detail\n\nDeep\n\n## Last\n\nEnd';
let adapter: CodeMirrorEditorAdapter;
let stop: () => void;
const connection = () => ({ current: adapter });
const idOf = (text: string) => readCurrentStructure(adapter)!.sections.find(section => section.text === text)!.id;
const pick = (id: string) => act(() => { revealStructureSection(connection(), id); });
const read = (materials = ['topic']) => readReferencedSection(connection(), materials);

beforeEach(() => {
  const host = document.createElement('div');
  document.body.append(host);
  adapter = new CodeMirrorEditorAdapter(host, { initialContent: CONTENT, nodeId: 'topic', onChange: () => undefined });
  openStructureView('topic');
  stop = followEditorStructure(adapter);
});
afterEach(() => { stop(); act(closeStructureView); adapter.destroy(); });

it('references the picked section without its subsections, until it is dropped or picked again', () => {
  render(<StructureAideSectionTag materialIds={['topic']} />);
  pick(idOf('First'));
  expect(screen.getByText('First', { selector: '.truncate' })).toBeInTheDocument();
  expect(read()?.context).toEqual({ markdown: '### First\n\nBody', title: 'First' });
  fireEvent.click(screen.getByRole('button', { name: 'Stop referencing this section' }));
  expect(screen.queryByText('First', { selector: '.truncate' })).toBeNull();
  expect(read()).toBeNull();
  pick(idOf('First'));
  expect(read()).not.toBeNull();
});

it('references nothing in a conversation about something else', () => {
  pick(idOf('First'));
  expect(read(['other'])).toBeNull();
});

it('puts a reply in place of the section it was asked about, and offers it again after undo', () => {
  pick(idOf('First'));
  rememberAideSection('turn', read()!);
  renameAideSectionTurn('turn', 'saved');
  pick(idOf('Last'));
  render(<>
    <StructureReplaceDialog connection={connection()} />
    <StructureAideMessageSection messageId="user-turn" />
    <StructureAideReplaceButton messageId="saved:assistant" text="Better" />
  </>);
  expect(screen.getByText('First', { selector: '.truncate' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
  expect(screen.getByRole('textbox', { name: 'Current text' })).toHaveValue('First\n\nBody');
  expect(screen.getByRole('textbox', { name: 'New text' })).toHaveValue('Better');
  fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
  expect(adapter.getContent()).toBe(CONTENT.replace('Body', 'Better'));
  expect(screen.getByRole('status')).toHaveTextContent('Replaced');
  act(() => { replaceStructureText(connection(), { id: idOf('First'), scope: 'own' }, 'Body'); });
  expect(screen.getByRole('button', { name: 'Replace' })).toBeInTheDocument();
});

it('offers no replacement once the section is gone', () => {
  pick(idOf('Last'));
  rememberAideSection('gone', read()!);
  render(<StructureAideReplaceButton messageId="gone" text="Better" />);
  expect(screen.getByRole('button', { name: 'Replace' })).toBeInTheDocument();
  act(() => { adapter.setContent('## Chapter\n\nOpening'); adapter.outline?.settle(); });
  expect(screen.queryByRole('button')).toBeNull();
});

it('keeps the properties above the opening text out of the reference and in the document', () => {
  pick('lead');
  expect(read()?.context.markdown).toBe('Lead');
  act(() => { replaceStructureText(connection(), { id: 'lead', scope: 'own' }, 'New lead'); });
  expect(adapter.getContent()).toBe(CONTENT.replace('Lead', 'New lead'));
});

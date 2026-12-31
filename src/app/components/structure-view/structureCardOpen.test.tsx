import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CodeMirrorEditorAdapter } from '../../../features/editor/adapters/CodeMirrorEditorAdapter';

import { StructureBoard } from './StructureBoard';
import { followEditorCaret, followEditorStructure } from './structureViewEditor';
import { closeStructureView, openStructureView, setStructureTextVisible, setStructureWindowWidth, useStructureViewStore } from './structureViewStore';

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
  render(<StructureBoard connection={{ current: adapter }} />);
  scrollIntoView.mockClear();
});
afterEach(() => { act(closeStructureView); unfollow(); adapter.destroy(); });

const card = (title: string) => screen.getByRole('heading', { level: 3, name: title }).closest<HTMLElement>('.structure-card')!;

it('edits a section in its card while the text is open, and brings the text to it', () => {
  fireEvent.click(card('Second'));
  expect(document.querySelector('.structure-editor .cm-content')).toHaveFocus();
  expect(adapter.getSelection().from).toBe(CONTENT.indexOf('Second') + 'Second'.length);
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

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CodeMirrorEditorAdapter } from '../../../features/editor/adapters/CodeMirrorEditorAdapter';
import { setExperimentalFeatureEnabled } from '../../../shared/platform/runtime/featurePreviewPreferences';
import { closeFeedView, openFeedView } from '../feed/feedViewStore';
import type { WorkspaceLayoutProps } from '../workspaceLayoutGroupedProps';

import { StructureBoard } from './StructureBoard';
import { readCurrentStructure } from './structureViewEditor';
import { isStructureViewOpen, openStructureView, setStructureEditing } from './structureViewStore';
import { useStructureViewController } from './useStructureViewController';

vi.stubGlobal('ResizeObserver', class { disconnect() {} observe() {} });
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;

const CONTENT = '# Article\n\n## Chapter\n\nOpening\n\n### First\n\nBody';
const OTHER = '# Other\n\n## Chapter\n\nElsewhere';
let adapter: CodeMirrorEditorAdapter;
let connection: { current: CodeMirrorEditorAdapter };

const topic = (id: string, content: string) => ({ content, id, kind: 'topic', title: id });
const propsFor = (activeNodeId: string) => ({
  document: { editorAdapterRef: connection, isEditorReadOnly: false },
  externalLibrary: { isExternalViewOpen: false },
  layoutChrome: { isImmersiveMode: false },
  navigation: { activeNodeId },
  nodeList: { nodesById: { other: topic('other', OTHER), topic: topic('topic', CONTENT) } },
  review: { isStudyMode: false },
  trash: { isTrashViewOpen: false, isViewingTrashNode: false },
  virtualView: { isVirtualViewOpen: false }
}) as unknown as WorkspaceLayoutProps;

function Host({ activeNodeId }: { activeNodeId: string }) {
  return useStructureViewController(propsFor(activeNodeId)) ? <StructureBoard connection={connection} /> : null;
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  setExperimentalFeatureEnabled('structureView', true);
  const host = document.createElement('div');
  document.body.append(host);
  adapter = new CodeMirrorEditorAdapter(host, { initialContent: CONTENT, nodeId: 'topic', onChange: () => undefined });
  connection = { current: adapter };
});
afterEach(() => {
  act(closeFeedView);
  adapter.destroy();
  act(() => setExperimentalFeatureEnabled('structureView', false));
});

function openTitle() {
  const view = render(<Host activeNodeId="topic" />);
  act(() => openStructureView('topic'));
  const { id } = readCurrentStructure(adapter)!.sections.find(section => section.text === 'Chapter')!;
  act(() => setStructureEditing({ caret: 0, id, kind: 'title' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Edit title' }), { target: { value: 'Typed' } });
  return view;
}

it('keeps a title being typed when Feed takes over the window', () => {
  openTitle();
  act(openFeedView);
  expect(isStructureViewOpen()).toBe(false);
  expect(adapter.getContent()).toBe(CONTENT.replace('Chapter', 'Typed'));
});

it('keeps a card being typed when Feed takes over the window', async () => {
  const { EditorView } = await import('@codemirror/view');
  render(<Host activeNodeId="topic" />);
  act(() => openStructureView('topic'));
  const { id } = readCurrentStructure(adapter)!.sections.find(section => section.text === 'First')!;
  act(() => setStructureEditing({ id, kind: 'text' }));
  const view = EditorView.findFromDOM(document.querySelector<HTMLElement>('.structure-editor .cm-content')!)!;
  act(() => view.dispatch({ changes: { from: view.state.doc.length, insert: ' typed' } }));
  act(openFeedView);
  expect(isStructureViewOpen()).toBe(false);
  expect(adapter.getContent()).toBe(`${CONTENT} typed`);
});

it('never writes an open edit into another topic', () => {
  const view = openTitle();
  adapter.setNodeId('other');
  adapter.setContent(OTHER);
  view.rerender(<Host activeNodeId="other" />);
  expect(isStructureViewOpen()).toBe(false);
  expect(adapter.getContent()).toBe(OTHER);
});

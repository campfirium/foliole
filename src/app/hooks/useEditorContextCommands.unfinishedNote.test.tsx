import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { savePendingAnnotations } from '../../store/pendingAnnotationSaves';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { DocumentPanelContextMenu } from '../components/DocumentPanelContextMenu';

import { useEditorContextCommands } from './useEditorContextCommands';

const originalNodes = useWorkspaceStore.getState().nodesById;
const noop = () => undefined;
const createHighlight = vi.fn<(...args: unknown[]) => Promise<string>>(async () => 'highlight-1');
const createCloze = vi.fn<(...args: unknown[]) => Promise<string>>(async () => 'cloze-1');
const REPEATED = 'Intro. Same words. Middle. Same words. End.';
const SECOND = REPEATED.lastIndexOf('Same words');
let selection = { from: SECOND, to: SECOND + 10 };
let editorText = REPEATED;

function topic(id: string, content: string) {
  return { content, id, kind: 'topic', parentNodeId: null, title: id } as unknown as Node;
}

function storeText(id: string, content: string) {
  useWorkspaceStore.setState((state) => ({ nodesById: { ...state.nodesById, [id]: topic(id, content) } }));
}

function Harness({ nodeId = 'one' }: { nodeId?: string }) {
  const nodesById = useWorkspaceStore((state) => state.nodesById);
  const commands = useEditorContextCommands({
    activeNode: nodesById[nodeId]!,
    activeNodeId: nodeId,
    createChildNode: () => null,
    createHighlightNodeFromSelection: createHighlight as never,
    createQANodeFromSelection: createCloze as never,
    deleteEditorAnnotationNodes: noop,
    deleteImageClozeRegion: noop,
    editorRef: EDITOR as never,
    flushPendingEditorDraft: () => { storeText('one', editorText); return true; },
    isTrashViewOpen: false,
    nodesById,
    onExitImmersiveMode: noop,
    onSelectNode: noop,
    trashedNodeIds: [],
    updateNodeContent: async () => true
  });
  return (
    <>
      <button onClick={() => commands.handleOpenSelectionNote()}>Annotate</button>
      <DocumentPanelContextMenu
        contextMenu={commands.contextMenu}
        onCloseContextMenu={commands.closeContextMenu}
        onCopyImage={noop}
        onCreateCloze={commands.handleCreateCloze}
        onCreateClozeFromPayload={commands.handleCreateClozeFromPayload}
        onCreateHighlight={commands.handleCreateHighlight}
        onCreateNote={commands.handleCreateNote}
        onCutImage={noop}
        onDeleteExistingHighlight={noop}
        onDeleteImage={noop}
        onExportImage={noop}
        onOpenExistingHighlight={noop}
      />
    </>
  );
}

const EDITOR = { current: { getContent: () => editorText, getSelectionRanges: () => [selection] } };

function writeNote() {
  // jsdom ranges have no layout, so a caret left in an earlier note cannot place the next panel.
  window.getSelection()?.removeAllRanges();
  fireEvent.click(screen.getByRole('button', { name: 'Annotate' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Reader thought' } });
}

const settle = () => act(async () => { await Promise.resolve(); });

beforeEach(() => {
  window.getSelection()?.removeAllRanges();
  createHighlight.mockReset();
  createHighlight.mockResolvedValue('highlight-1');
  createCloze.mockClear();
  editorText = REPEATED;
  selection = { from: SECOND, to: SECOND + 10 };
  useWorkspaceStore.setState({ nodesById: { one: topic('one', REPEATED), two: topic('two', 'Other') } });
});

afterEach(() => { useWorkspaceStore.setState({ nodesById: originalNodes }); });

it('saves the first words at once and shows the note until it is left', async () => {
  renderWithLocalization(<Harness />);
  writeNote();
  await settle();
  expect(createHighlight).toHaveBeenCalledOnce();
  expect(createHighlight.mock.calls[0]![1]).toContain('Reader thought');
  expect(screen.getByRole('textbox')).toHaveValue('Reader thought');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

it('leaves nothing behind when a note was opened but not written', async () => {
  renderWithLocalization(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Annotate' }));
  fireEvent.keyDown(window, { key: 'Escape' });
  await settle();
  expect(createHighlight).not.toHaveBeenCalled();
});

it('places a note that failed to save on its passage after the text before it changed', async () => {
  createHighlight.mockResolvedValueOnce(null as never);
  renderWithLocalization(<Harness />);
  writeNote();
  await settle();
  editorText = `New opening. ${editorText}`;
  act(() => { storeText('one', editorText); });
  await act(async () => { await savePendingAnnotations(); });
  const link = createHighlight.mock.calls[1]![3] as { locator: { from: number; originalText: string; to: number } };
  expect(link.locator).toEqual({ from: SECOND + 13, originalText: 'Same words', to: SECOND + 23 });
});

it('closes the note when another topic is opened', async () => {
  const view = renderWithLocalization(<Harness />);
  writeNote();
  view.rerender(<Harness nodeId="two" />);
  await settle();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  view.rerender(<Harness />);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(createHighlight).toHaveBeenCalledOnce();
});

it('treats Highlight as done and gives a cloze its own anchor once the note is written', async () => {
  renderWithLocalization(<Harness />);
  writeNote();
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Highlight' }));
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(createHighlight).toHaveBeenCalledOnce();

  writeNote();
  await settle();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cloze' })); });
  expect(createCloze).toHaveBeenCalledOnce();
  expect(createCloze.mock.calls[0]![3]).not.toBe(createHighlight.mock.calls[1]![2]);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

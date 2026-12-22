import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { DocumentPanelContextMenu } from '../components/DocumentPanelContextMenu';

import { useEditorContextCommands } from './useEditorContextCommands';

const originalNodes = useWorkspaceStore.getState().nodesById;
const noop = () => undefined;
const createHighlight = vi.fn<(...args: unknown[]) => Promise<string>>(async () => 'highlight-1');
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

function Harness({ hidden = false, nodeId = 'one' }: { hidden?: boolean; nodeId?: string }) {
  const nodesById = useWorkspaceStore((state) => state.nodesById);
  const commands = useEditorContextCommands({
    activeNode: nodesById[nodeId]!,
    activeNodeId: nodeId,
    createChildNode: () => null,
    createHighlightNodeFromSelection: createHighlight as never,
    createQANodeFromSelection: () => null,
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
      {hidden ? null : (
        <DocumentPanelContextMenu
          contextMenu={commands.contextMenu}
          onCloseContextMenu={commands.closeContextMenu}
          onCopyImage={noop}
          onCreateCloze={commands.handleCreateCloze}
          onCreateHighlight={commands.handleCreateHighlight}
          onCreateNote={commands.handleCreateNote}
          onCutImage={noop}
          onDeleteExistingHighlight={noop}
          onDeleteImage={noop}
          onExportImage={noop}
          onOpenExistingHighlight={noop}
        />
      )}
    </>
  );
}

const EDITOR = { current: { getContent: () => editorText, getSelectionRanges: () => [selection] } };

function writeNote() {
  fireEvent.click(screen.getByRole('button', { name: 'Annotate' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Reader thought' } });
}

async function save() {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
}

beforeEach(() => {
  // jsdom ranges have no layout, so a caret left by the previous test cannot place the note panel.
  window.getSelection()?.removeAllRanges();
  createHighlight.mockClear();
  editorText = REPEATED;
  selection = { from: SECOND, to: SECOND + 10 };
  useWorkspaceStore.setState({ nodesById: { one: topic('one', REPEATED), two: topic('two', 'Other') } });
});

afterEach(() => { useWorkspaceStore.setState({ nodesById: originalNodes }); });

it('saves the note on the passage it was opened for after text before and after it changed', async () => {
  renderWithLocalization(<Harness />);
  writeNote();
  editorText = `New opening. ${editorText}`;
  act(() => { storeText('one', editorText); });
  editorText = `${editorText} Same words.`;
  await save();
  const link = createHighlight.mock.calls[0]![3] as { locator: { from: number; originalText: string; to: number } };
  expect(link.locator).toEqual({ from: SECOND + 13, originalText: 'Same words', to: SECOND + 23 });
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

it('puts the note away with its topic and reopens it on return', async () => {
  const view = renderWithLocalization(<Harness />);
  writeNote();
  view.rerender(<Harness nodeId="two" />);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  view.rerender(<Harness />);
  expect(screen.getByRole('textbox')).toHaveValue('Reader thought');
  await save();
  expect(createHighlight).toHaveBeenCalledOnce();
  view.rerender(<Harness nodeId="two" />);
  view.rerender(<Harness />);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

it('keeps the note while another view covers the document, and drops it once cancelled', () => {
  const view = renderWithLocalization(<Harness />);
  writeNote();
  view.rerender(<Harness hidden />);
  fireEvent.mouseDown(document.body, { button: 0 });
  view.rerender(<Harness />);
  expect(screen.getByRole('textbox')).toHaveValue('Reader thought');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  view.rerender(<Harness nodeId="two" />);
  view.rerender(<Harness />);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

it('leaves the note open when its toolbar is used for a highlight', async () => {
  renderWithLocalization(<Harness />);
  writeNote();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Highlight' })); });
  expect(createHighlight).not.toHaveBeenCalled();
  expect(screen.getByRole('textbox')).toHaveValue('Reader thought');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
});

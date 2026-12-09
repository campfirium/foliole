import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { AppearanceSettingsProvider } from '../../../features/settings/context/AppearanceSettingsProvider';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';
import { createInitialWorkspaceState, useWorkspaceStore } from '../../../store/workspaceStore';

import { FeedAnnotationSurface } from './FeedAnnotationSurface';
import { requestActiveFeedSelectionAnnotation } from './feedSelectionAnnotation';

const BODY = 'Paper boats drift downstream.';
const createHighlight = vi.fn(async () => 'highlight-1');
const createCloze = vi.fn(async () => 'cloze-1');
const onOpenNode = vi.fn();
const deleteAnnotations = vi.fn();
const updateContent = vi.fn(async () => true);

const ITEM = { id: 'item-1', libraryState: 'saved', readwiseNodeId: null, title: 'Probe', topicNodeId: 'topic-1', updatedAt: '2026-12-08T00:00:00.000Z' } as never;

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

beforeEach(() => {
  createHighlight.mockClear();
  createCloze.mockClear();
  onOpenNode.mockClear();
  deleteAnnotations.mockClear();
  updateContent.mockClear();
  useWorkspaceStore.setState({
    ...createInitialWorkspaceState(new Date('2026-12-08T00:00:00.000Z')),
    createHighlightNodeFromSelection: createHighlight,
    createQANodeFromSelection: createCloze,
    deleteEditorAnnotationNodes: deleteAnnotations,
    updateNodeContent: updateContent,
    nodesById: {
      'topic-1': {
        anchorLink: null, content: BODY, createdAt: '2026-12-08T00:00:00.000Z', id: 'topic-1', kind: 'topic',
        parentNodeId: null, reveal: null, review: null, title: 'Probe', updatedAt: '2026-12-08T00:00:00.000Z'
      }
    } as never
  });
});

const readerHosts: HTMLElement[] = [];

afterEach(() => {
  readerHosts.splice(0).forEach((host) => host.remove());
});

function selectInFeedReader() {
  const adapter = {
    getContent: () => BODY,
    getSelection: () => ({ from: 6, to: 11 }),
    getSelectionRanges: () => [{ from: 6, to: 11 }],
    onScroll: () => () => undefined
  } as unknown as EditorAdapter;
  const editorRef = { current: adapter };
  renderWithLocalization(
    <AppearanceSettingsProvider>
      <FeedAnnotationSurface editorRef={editorRef} item={ITEM} nodeId="topic-1" onOpenNode={onOpenNode} readerBodyStart={0} />
    </AppearanceSettingsProvider>
  );
  const editor = document.createElement('div');
  editor.className = 'cm-editor';
  const span = document.createElement('span');
  span.textContent = 'boats';
  editor.append(span);
  document.body.append(editor);
  readerHosts.push(editor);
  act(() => {
    span.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 300, clientY: 200 }));
  });
}

it.each([
  { library: 'on the review-complete page', state: { activeNodeId: null } },
  { library: 'showing a trashed document', state: { activeNodeId: 'trashed-1', trashedNodeIds: ['trashed-1'] } }
])("highlights the selected Feed text as a child of the post's Topic while the library is $library", ({ state }) => {
  useWorkspaceStore.setState((current) => ({
    ...state,
    nodesById: { ...current.nodesById, 'trashed-1': { ...current.nodesById['topic-1']!, id: 'trashed-1', title: 'Old' } }
  }) as never);
  const libraryDocument = useWorkspaceStore.getState().activeNodeId;
  selectInFeedReader();
  fireEvent.click(screen.getByRole('button', { name: 'Highlight' }));
  expect(createHighlight).toHaveBeenCalledWith(
    'topic-1', 'boats', expect.any(String),
    expect.objectContaining({ kind: 'highlight', locator: expect.objectContaining({ from: 6, originalText: 'boats', to: 11 }) }),
    null
  );
  expect(useWorkspaceStore.getState().activeNodeId).toBe(libraryDocument);
});

it("makes a cloze on the post's Topic from the Feed toolbar", () => {
  selectInFeedReader();
  fireEvent.click(screen.getByRole('button', { name: 'Cloze' }));
  expect(createCloze).toHaveBeenCalledWith(
    'topic-1', expect.any(String), 'boats', expect.any(String), expect.objectContaining({ kind: 'cloze' })
  );
});

function addSavedHighlight(content: string) {
  useWorkspaceStore.setState((current) => ({
    nodesById: {
      ...current.nodesById,
      'highlight-1': {
        anchorLink: { kind: 'highlight', locator: { from: 6, originalText: 'boats', to: 11 } },
        content, createdAt: '2026-12-08T00:00:00.000Z', id: 'highlight-1', kind: 'topic',
        parentNodeId: 'topic-1', reveal: null, review: null, title: 'boats', updatedAt: '2026-12-08T00:00:00.000Z'
      }
    }
  }) as never);
}

function clickSavedHighlight() {
  const adapter = {
    getContent: () => BODY,
    getDocumentPositionAtClientPoint: () => 8,
    getSelection: () => ({ from: 8, to: 8 }),
    getSelectionRanges: () => [{ from: 8, to: 8 }],
    onScroll: () => () => undefined
  } as unknown as EditorAdapter;
  renderWithLocalization(
    <AppearanceSettingsProvider>
      <FeedAnnotationSurface editorRef={{ current: adapter }} item={ITEM} nodeId="topic-1" onOpenNode={onOpenNode} readerBodyStart={0} />
    </AppearanceSettingsProvider>
  );
  const editor = document.createElement('div');
  editor.className = 'cm-editor';
  const mark = document.createElement('span');
  mark.className = 'cm-md-highlight';
  mark.textContent = 'boats';
  editor.append(mark);
  document.body.append(editor);
  readerHosts.push(editor);
  act(() => {
    mark.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 300, clientY: 200 }));
  });
}

it('opens a saved highlight in the library from its Feed toolbar', () => {
  addSavedHighlight('> boats');
  clickSavedHighlight();
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  expect(onOpenNode).toHaveBeenCalledWith('highlight-1');
});

it('deletes a saved highlight from its Feed toolbar', () => {
  addSavedHighlight('> boats');
  clickSavedHighlight();
  fireEvent.click(screen.getByRole('button', { name: 'Close Highlight' }));
  expect(deleteAnnotations).toHaveBeenCalledWith(['highlight-1']);
});

it('edits the note of a saved highlight without losing its excerpt', async () => {
  addSavedHighlight('> boats');
  clickSavedHighlight();
  fireEvent.click(screen.getByRole('button', { name: 'Add Annotation' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'drift' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
  expect(updateContent).toHaveBeenCalledTimes(1);
  const saved = updateContent.mock.calls[0] as unknown as [string, string, unknown];
  expect(saved[0]).toBe('highlight-1');
  expect(saved[1]).toContain('boats');
  expect(saved[1]).toContain('drift');
});

function annotateFromCommand(kind: 'cloze' | 'highlight' | 'note') {
  const adapter = {
    getContent: () => BODY,
    getSelection: () => ({ from: 6, to: 11 }),
    getSelectionRanges: () => [{ from: 6, to: 11 }],
    onScroll: () => () => undefined
  } as unknown as EditorAdapter;
  renderWithLocalization(
    <AppearanceSettingsProvider>
      <FeedAnnotationSurface editorRef={{ current: adapter }} item={ITEM} nodeId="topic-1" onOpenNode={onOpenNode} readerBodyStart={0} />
    </AppearanceSettingsProvider>
  );
  const mainCommand = vi.fn();
  let handled = false;
  act(() => { handled = requestActiveFeedSelectionAnnotation({ annotate: mainCommand, editor: () => null }, kind); });
  return { handled, mainCommand };
}

it.each([
  { kind: 'highlight' as const, made: () => createHighlight },
  { kind: 'cloze' as const, made: () => createCloze }
])('runs the $kind palette or keyboard command on the Feed reader selection, not on Main', ({ kind, made }) => {
  const { handled, mainCommand } = annotateFromCommand(kind);
  expect(handled).toBe(true);
  expect(made()).toHaveBeenCalledTimes(1);
  expect(mainCommand).not.toHaveBeenCalled();
  expect(onOpenNode).not.toHaveBeenCalled();
});

it('opens the note panel on the Feed reader selection for the add-note command', () => {
  // jsdom has no layout, so the note panel's anchor rectangle is stubbed.
  const rectangle = { bottom: 20, height: 10, left: 10, right: 40, top: 10, width: 30, x: 10, y: 10, toJSON: () => ({}) };
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rectangle });
  const { handled, mainCommand } = annotateFromCommand('note');
  expect(handled).toBe(true);
  expect(screen.getByRole('textbox')).toBeInTheDocument();
  expect(mainCommand).not.toHaveBeenCalled();
  delete (Range.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect;
});

import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { AppearanceSettingsProvider } from '../../../features/settings/context/AppearanceSettingsProvider';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';
import { createInitialWorkspaceState, useWorkspaceStore } from '../../../store/workspaceStore';

import { FeedAnnotationSurface } from './FeedAnnotationSurface';

const BODY = 'Paper boats drift downstream.';
const createHighlight = vi.fn(async () => 'highlight-1');
const createCloze = vi.fn(async () => 'cloze-1');

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

beforeEach(() => {
  createHighlight.mockClear();
  createCloze.mockClear();
  useWorkspaceStore.setState({
    ...createInitialWorkspaceState(new Date('2026-12-08T00:00:00.000Z')),
    createHighlightNodeFromSelection: createHighlight,
    createQANodeFromSelection: createCloze,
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
    getSelectionRanges: () => [{ from: 6, to: 11 }]
  } as unknown as EditorAdapter;
  const editorRef = { current: adapter };
  renderWithLocalization(
    <AppearanceSettingsProvider>
      <FeedAnnotationSurface editorRef={editorRef} nodeId="topic-1" />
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

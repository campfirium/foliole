// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { formatFeedTopicContent } from '../../../../lib/core/feed/feedLibrarySave';
import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { AppearanceSettingsProvider } from '../../../features/settings/context/AppearanceSettingsProvider';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';
import { createInitialWorkspaceState, useWorkspaceStore } from '../../../store/workspaceStore';

import { FeedAnnotationSurface } from './FeedAnnotationSurface';
import { formatFeedModeMarkdown } from './FeedModeDocument';

const repository = vi.hoisted(() => ({ saveToLibrary: vi.fn() }));
const ui = vi.hoisted(() => ({ notice: vi.fn() }));
vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => repository }));
vi.mock('../../../shared/ui/AppRuntimeNotice', () => ({ showAppRuntimeNotice: ui.notice }));
vi.mock('../../../store/workspaceNodePreparation', () => ({ ensureWorkspaceNodeDocumentReady: vi.fn(async () => null) }));

const STAMP = '2026-12-08T00:00:00.000Z';
const ITEM = {
  author: 'Ann', content: 'Boats drift.\n\nThe boats sat. The boats ran.\n\n# Part\n\nEnd.', contentKind: 'full', id: 'item-1',
  imageUrl: null, libraryState: 'none', publishedAt: STAMP, readwiseNodeId: null, siteName: 'Boats Site',
  summary: 'About boats', title: 'Boats', topicNodeId: 'topic-1', updatedAt: STAMP, url: 'https://a.example/p'
} as unknown as FeedItemWithLibraryMatch;
const READER = formatFeedModeMarkdown(ITEM);
const BODY_START = formatFeedModeMarkdown({ ...ITEM, content: '' }).length;
const createHighlight = vi.fn(async () => 'highlight-1');
const hosts: HTMLElement[] = [];

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

beforeEach(() => {
  createHighlight.mockClear();
  ui.notice.mockClear();
  repository.saveToLibrary.mockReset();
  repository.saveToLibrary.mockImplementation(async () => {
    useWorkspaceStore.setState((current) => ({
      nodesById: {
        ...current.nodesById,
        'topic-1': {
          anchorLink: null, content: formatFeedTopicContent(ITEM as never), createdAt: STAMP, id: 'topic-1', kind: 'topic',
          parentNodeId: 'special-inbox', reveal: null, review: null, title: 'Boats', updatedAt: STAMP
        }
      }
    }) as never);
    return { nodeId: 'topic-1', status: 'created' };
  });
  useWorkspaceStore.setState({
    ...createInitialWorkspaceState(new Date(STAMP)),
    createHighlightNodeFromSelection: createHighlight,
    nodesById: {}
  });
});

afterEach(() => hosts.splice(0).forEach((host) => host.remove()));

/** Selects `text`'s `index`-th occurrence in the reader's body and opens the toolbar over it. */
function selectInDraftReader(text: string, index: number) {
  let from = BODY_START - 1;
  for (let count = 0; count <= index; count += 1) from = READER.indexOf(text, from + 1);
  const adapter = {
    getContent: () => READER,
    getSelection: () => ({ from, to: from + text.length }),
    getSelectionRanges: () => [{ from, to: from + text.length }],
    onScroll: () => () => undefined
  } as unknown as EditorAdapter;
  const onOpenNode = vi.fn();
  renderWithLocalization(
    <AppearanceSettingsProvider>
      <FeedAnnotationSurface draft editorRef={{ current: adapter }} item={ITEM} nodeId="topic-1" onOpenNode={onOpenNode} readerBodyStart={BODY_START} />
    </AppearanceSettingsProvider>
  );
  const editor = document.createElement('div');
  editor.className = 'cm-editor';
  const span = document.createElement('span');
  span.textContent = text;
  editor.append(span);
  document.body.append(editor);
  hosts.push(editor);
  act(() => {
    span.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 300, clientY: 200 }));
  });
  return { from, onOpenNode };
}

it('saves only the text, then highlights the same occurrence in the new Topic without leaving Feed', async () => {
  const activeBefore = useWorkspaceStore.getState().activeNodeId;
  const { onOpenNode } = selectInDraftReader('boats', 1);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Highlight' })); });
  await waitFor(() => expect(createHighlight).toHaveBeenCalledTimes(1));

  expect(repository.saveToLibrary).toHaveBeenCalledWith('item-1', { textOnly: true });
  const topic = useWorkspaceStore.getState().nodesById['topic-1']!.content;
  const [parent, text, , link] = createHighlight.mock.calls[0] as unknown as [string, string, string, { locator: { from: number; originalText: string; to: number } }];
  expect(parent).toBe('topic-1');
  expect(text).toBe('boats');
  // "boats" sits in the meta line and in the summary and title of the saved Topic; the second one in the body is meant.
  expect(topic.slice(link.locator.from)).toMatch(/^boats ran/);
  expect(link.locator.originalText).toBe('boats');
  expect(onOpenNode).not.toHaveBeenCalled();
  expect(useWorkspaceStore.getState().activeNodeId).toBe(activeBefore);
  expect(ui.notice).toHaveBeenCalledWith('Saved to Inbox.', 'success', expect.objectContaining({ label: 'Open in library' }));
});

it('keeps the saved Topic but makes no annotation when the text cannot be found there', async () => {
  repository.saveToLibrary.mockImplementationOnce(async () => {
    useWorkspaceStore.setState((current) => ({
      nodesById: {
        ...current.nodesById,
        'topic-1': {
          anchorLink: null, content: '# Boats\n\nSomething else entirely.', createdAt: STAMP, id: 'topic-1', kind: 'topic',
          parentNodeId: 'special-inbox', reveal: null, review: null, title: 'Boats', updatedAt: STAMP
        }
      }
    }) as never);
    return { nodeId: 'topic-1', status: 'created' };
  });
  selectInDraftReader('boats', 0);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Highlight' })); });
  await waitFor(() => expect(ui.notice).toHaveBeenCalledWith('Saved to Inbox, but the selected text could not be marked.', 'info', expect.anything()));
  expect(createHighlight).not.toHaveBeenCalled();
});

function trashedTopic(content: string) {
  return {
    anchorLink: null, content, createdAt: STAMP, id: 'topic-1', kind: 'topic', parentNodeId: 'special-trash', reveal: null,
    review: null, title: 'Boats', updatedAt: STAMP
  };
}

/** A save that brings the Topic back out of the trash, as the library does for a post whose Topic was deleted. */
function restoreOnSave(content: string) {
  repository.saveToLibrary.mockImplementationOnce(async () => {
    useWorkspaceStore.setState((current) => ({
      nodesById: { ...current.nodesById, 'topic-1': { ...trashedTopic(content), parentNodeId: 'special-inbox' } },
      trashedNodeIds: current.trashedNodeIds.filter((id) => id !== 'topic-1')
    }) as never);
    return { nodeId: 'topic-1', status: 'restored' };
  });
}

it('restores a trashed post Topic on the first highlight and marks the same occurrence there', async () => {
  useWorkspaceStore.setState({ nodesById: { 'topic-1': trashedTopic('old') } as never, trashedNodeIds: ['topic-1'] });
  restoreOnSave(formatFeedTopicContent(ITEM as never));
  const { onOpenNode } = selectInDraftReader('boats', 1);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Highlight' })); });
  await waitFor(() => expect(createHighlight).toHaveBeenCalledTimes(1));
  const [parent, , , link] = createHighlight.mock.calls[0] as unknown as [string, string, string, { locator: { from: number } }];
  expect(parent).toBe('topic-1');
  expect(useWorkspaceStore.getState().nodesById['topic-1']!.content.slice(link.locator.from)).toMatch(/^boats ran/);
  expect(useWorkspaceStore.getState().trashedNodeIds).not.toContain('topic-1');
  expect(ui.notice).toHaveBeenCalledWith('Restored from trash.', 'success', expect.objectContaining({ label: 'Open in library' }));
  expect(onOpenNode).not.toHaveBeenCalled();
});

it('restores a trashed post Topic but makes no annotation when its text was edited away', async () => {
  useWorkspaceStore.setState({ nodesById: { 'topic-1': trashedTopic('old') } as never, trashedNodeIds: ['topic-1'] });
  restoreOnSave('# Boats\n\nRewritten completely.');
  selectInDraftReader('boats', 0);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Highlight' })); });
  await waitFor(() => expect(ui.notice).toHaveBeenCalledWith('Saved to Inbox, but the selected text could not be marked.', 'info', expect.anything()));
  expect(ui.notice).toHaveBeenCalledWith('Restored from trash.', 'success', expect.anything());
  expect(createHighlight).not.toHaveBeenCalled();
});

it('tries a first note again until the post is saved, on the same occurrence', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    repository.saveToLibrary.mockRejectedValueOnce(new Error('disk'));
    selectInDraftReader('boats', 1);
    fireEvent.click(screen.getByRole('button', { name: 'Add Annotation' }));
    await act(async () => { fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Mine' } }); });
    expect(createHighlight).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    await waitFor(() => expect(createHighlight).toHaveBeenCalledTimes(1));
    const [parent, text, , link] = createHighlight.mock.calls[0] as unknown as [string, string, string, { locator: { from: number } }];
    expect(parent).toBe('topic-1');
    expect(text).toContain('Mine');
    expect(useWorkspaceStore.getState().nodesById['topic-1']!.content.slice(link.locator.from)).toMatch(/^boats ran/);
  } finally {
    vi.useRealTimers();
  }
});

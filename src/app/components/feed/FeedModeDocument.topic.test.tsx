import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { Node } from '../../../features/nodes/model/nodeTypes';
import { AppearanceSettingsProvider } from '../../../features/settings/context/AppearanceSettingsProvider';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';
import type { ExternalLinkOpenRequest } from '../../../shared/platform/externalLinkOpenRequest';
import { createInitialWorkspaceState, useWorkspaceStore } from '../../../store/workspaceStore';

import { FeedModeDocument } from './FeedModeDocument';

const loadDocument = vi.hoisted(() => vi.fn());
const openInBrowser = vi.hoisted(() => vi.fn());
const editorProps = vi.hoisted(() => ({ current: null as null | { decorations: unknown; nodeId: string | null; value: string } }));

vi.mock('../../../features/editor/components/MarkdownEditor', () => ({
  MarkdownEditor: (props: {
    nodeId: string | null; onOpenExternalLink?: (request: ExternalLinkOpenRequest) => void; textAnchorDecorations?: unknown; value: string;
  }) => {
    editorProps.current = { decorations: props.textAnchorDecorations, nodeId: props.nodeId, value: props.value };
    const open = (request: Partial<ExternalLinkOpenRequest>) =>
      props.onOpenExternalLink?.({ anchorPoint: { x: 1, y: 1 }, href: 'https://example.com/guide', ...request });
    return <div data-testid="mock-markdown-editor">{props.value}
      <button onClick={() => open({})} type="button">link</button>
      <button onClick={() => open({ target: 'browser' })} type="button">link with Command</button>
    </div>;
  }
}));
vi.mock('../LinkPanelStack', () => ({
  LinkPanelStack: (props: { panels: Array<{ currentUrl: string }> }) => <>{props.panels.map((panel) =>
    <div key={panel.currentUrl} role="dialog">{panel.currentUrl}</div>)}</>
}));
vi.mock('../../../shared/platform/bridge', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  openExternalUrl: openInBrowser
}));
vi.mock('../../hooks/desktopNodeDocumentLoad', () => ({ loadDesktopNodeDocument: loadDocument }));
vi.mock('../../../shared/platform/workspaceRuntimeRepository', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasWorkspaceRuntimeRepository: () => true
}));
vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => null }));

const TOPIC_BODY = '# Local-first storage\n\nSaved body with a highlighted phrase.';

function node(overrides: Partial<Node> & Pick<Node, 'id'>): Node {
  return {
    anchorLink: null, content: '', createdAt: '2026-12-08T00:00:00.000Z', kind: 'topic', parentNodeId: null,
    reveal: null, review: null, title: overrides.id, updatedAt: '2026-12-08T00:00:00.000Z', ...overrides
  } as Node;
}

function item(overrides: Partial<FeedItemWithLibraryMatch> = {}): FeedItemWithLibraryMatch {
  return {
    author: null, content: 'Feed body text.', contentKind: 'full', fetchedAt: '2026-12-08T10:00:00.000Z', fetchedHere: false,
    id: 'item-1', imageUrl: null, isRead: false, libraryState: 'saved', publishedAt: null,
    readwiseNodeId: null, scrollRatio: null, siteName: 'Example', sourceId: 's1', summary: null,
    title: 'Local-first storage', topicNodeId: 'topic-1', updatedAt: '2026-12-08T10:00:00.000Z', url: 'https://example.com/a',
    wordCount: 10, ...overrides
  } as FeedItemWithLibraryMatch;
}

function renderDocument(feedItem: FeedItemWithLibraryMatch) {
  return renderWithLocalization(
    <AppearanceSettingsProvider>
      <FeedModeDocument item={feedItem} onEditorReady={vi.fn()} onOpenNode={vi.fn()}
        onOpenOriginal={vi.fn()} onSave={vi.fn()} onSelect={vi.fn()} onToggleRead={vi.fn()} />
    </AppearanceSettingsProvider>
  );
}

const from = TOPIC_BODY.indexOf('highlighted');
const highlight = node({
  anchorLink: { id: 'hl-1', kind: 'highlight', locator: { from, originalText: 'highlighted', to: from + 'highlighted'.length } },
  content: 'highlighted', id: 'child-1', parentNodeId: 'topic-1'
} as Partial<Node> & Pick<Node, 'id'>);

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

beforeEach(() => {
  loadDocument.mockReset().mockResolvedValue(null);
  openInBrowser.mockReset();
  editorProps.current = null;
  useWorkspaceStore.setState(createInitialWorkspaceState(new Date('2026-12-08T00:00:00.000Z')));
});

it('reads a saved post from its library Topic with the highlights already made, leaving the library on its own document', () => {
  // A Topic body Feed already loaded stays in memory through the renderer keep list.
  useWorkspaceStore.setState({
    nodesById: { 'child-1': highlight, 'topic-1': node({ content: TOPIC_BODY, id: 'topic-1' }) },
    rendererBoundaryKeepNodeIds: ['topic-1']
  });
  const libraryDocument = useWorkspaceStore.getState().activeNodeId;
  renderDocument(item());

  expect(screen.getByTestId('feed-article-reader')).toHaveAttribute('data-feed-reader-source', 'topic');
  expect(editorProps.current?.nodeId).toBe('topic-1');
  expect(editorProps.current?.value).toBe(TOPIC_BODY);
  expect(editorProps.current?.decorations).toEqual([expect.objectContaining({ from, kind: 'highlight', to: from + 11 })]);
  expect(useWorkspaceStore.getState().activeNodeId).toBe(libraryDocument);
  expect(loadDocument).not.toHaveBeenCalled();
});

it('reads a post found in the library through Readwise from that Topic', () => {
  useWorkspaceStore.setState({ nodesById: { 'rw-1': node({ content: 'Readwise body', id: 'rw-1' }) }, rendererBoundaryKeepNodeIds: ['rw-1'] });
  renderDocument(item({ libraryState: 'none', readwiseNodeId: 'rw-1' }));
  expect(editorProps.current?.nodeId).toBe('rw-1');
  expect(editorProps.current?.value).toBe('Readwise body');
});

it('shows the Feed text for a post not in the library', () => {
  useWorkspaceStore.setState({ nodesById: { 'topic-1': node({ content: TOPIC_BODY, id: 'topic-1' }) } });
  renderDocument(item({ libraryState: 'none' }));
  expect(screen.getByTestId('feed-article-reader')).toHaveAttribute('data-feed-reader-source', 'feed');
  expect(editorProps.current?.nodeId).toBeNull();
  expect(editorProps.current?.value).toContain('Feed body text.');
});

it('loads a Topic body not yet in memory for the reader, and keeps the Feed text when it cannot be read', async () => {
  let resolve: (value: null) => void = () => undefined;
  loadDocument.mockReturnValue(new Promise((done) => { resolve = done; }));
  useWorkspaceStore.setState({ nodesById: { 'topic-1': node({ content: TOPIC_BODY, id: 'topic-1' }) } });
  const libraryDocument = useWorkspaceStore.getState().activeNodeId;
  renderDocument(item());
  expect(loadDocument).toHaveBeenCalledWith('topic-1', { keepWarm: true }, expect.any(Function));
  expect(screen.getByTestId('feed-article-reader')).toHaveAttribute('data-feed-reader-source', 'loading');

  await act(async () => resolve(null));
  await waitFor(() => expect(screen.getByTestId('feed-article-reader')).toHaveAttribute('data-feed-reader-source', 'feed'));
  expect(editorProps.current?.value).toContain('Feed body text.');
  expect(useWorkspaceStore.getState().activeNodeId).toBe(libraryDocument);
});

it.each(['saved', 'none'] as const)('opens a link in the text of a post (library state: %s) in a preview, or in the browser with Command', async (libraryState) => {
  useWorkspaceStore.setState({
    nodesById: { 'topic-1': node({ content: TOPIC_BODY, id: 'topic-1' }) }, rendererBoundaryKeepNodeIds: ['topic-1']
  });
  renderDocument(item({ libraryState }));
  fireEvent.click(screen.getByText('link with Command'));
  expect(openInBrowser).toHaveBeenCalledExactlyOnceWith('https://example.com/guide');
  expect(screen.queryByRole('dialog')).toBeNull();

  fireEvent.click(screen.getByText('link'));
  expect(await screen.findByRole('dialog')).toHaveTextContent('https://example.com/guide');
  expect(openInBrowser).toHaveBeenCalledOnce();
});

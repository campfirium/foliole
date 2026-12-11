import { act, fireEvent, renderHook, screen } from '@testing-library/react';
import { createElement, useEffect, type ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import type { Node } from '../../../features/nodes/model/nodeTypes';
import { AppearanceSettingsProvider } from '../../../features/settings/context/AppearanceSettingsProvider';
import { LocalizationProvider } from '../../../shared/localization/LocalizationProvider';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';
import { createInitialWorkspaceState, useWorkspaceStore } from '../../../store/workspaceStore';
import { resolveShowDocumentOutline } from '../workspaceGridContentModel';

import { FeedDocumentColumn } from './FeedModeColumns';
import type { FeedModeValue } from './FeedModeContext';
import { closeFeedView, openFeedManagement, openFeedView } from './feedViewStore';
import { useFeedOutlineDocument } from './FeedWorkspaceLayout';

const revealPosition = vi.hoisted(() => vi.fn());
const getDocumentPositionAtViewportY = vi.hoisted(() => vi.fn(() => 0));
const feedModeState = vi.hoisted(() => ({ current: null as null | { current: FeedItemWithLibraryMatch | null; readerRef: { current: EditorAdapter | null } } }));

vi.mock('./FeedModeContext', () => ({ useFeedMode: () => feedModeState.current }));
vi.mock('../../../features/editor/components/MarkdownEditor', () => ({
  MarkdownEditor: (props: { onReady?: (adapter: EditorAdapter | null) => void; value: string }) => {
    useEffect(() => {
      const adapter = {
        getContent: () => props.value,
        getDocumentPositionAtViewportY,
        getScrollMetrics: () => ({ clientHeight: 400, scrollHeight: 1200, scrollTop: 0 }),
        getSelection: () => ({ from: 0, to: 0 }),
        onScroll: () => () => undefined,
        revealPosition,
        setScrollTop: vi.fn()
      } as unknown as EditorAdapter;
      props.onReady?.(adapter);
      return () => props.onReady?.(null);
    }, [props.onReady, props.value]);
    return <div data-testid="mock-markdown-editor">{props.value}</div>;
  }
}));
vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => null }));

function createItem(overrides: Partial<FeedItemWithLibraryMatch> = {}): FeedItemWithLibraryMatch {
  return {
    author: null, content: '## Section One\n\nFirst paragraph.\n\n### Detail\n\nMore text.', contentKind: 'full',
    fetchedAt: '2026-12-10T10:00:00.000Z', fetchedHere: false, id: 'item-1', imageUrl: null, isIgnored: false,
    isRead: false, libraryState: 'none', publishedAt: null, readwiseNodeId: null, scrollRatio: null, siteName: 'Example',
    sourceId: 's1', summary: null, title: 'Feed Article', topicNodeId: 'topic-1', updatedAt: '2026-12-10T10:00:00.000Z',
    url: 'https://example.com/a', wordCount: 20, ...overrides
  } as FeedItemWithLibraryMatch;
}

function renderDocument(item: FeedItemWithLibraryMatch, showDocumentOutline = true) {
  const feed = {
    commands: { openNode: vi.fn(), openOriginal: vi.fn(), save: vi.fn(), setFlag: vi.fn() },
    current: item,
    model: { currentId: item.id, select: vi.fn() },
    openSettings: vi.fn(),
    readerRef: { current: null },
    searchOpen: false,
    shortcutsOpen: false,
    setSearchOpen: vi.fn()
  } as unknown as FeedModeValue;
  return renderWithLocalization(
    <AppearanceSettingsProvider>
      <FeedDocumentColumn feed={feed} showDocumentOutline={showDocumentOutline} />
    </AppearanceSettingsProvider>
  );
}

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

beforeEach(() => {
  vi.useFakeTimers();
  revealPosition.mockReset();
  getDocumentPositionAtViewportY.mockReturnValue(0);
  feedModeState.current = null;
  closeFeedView();
  useWorkspaceStore.setState(createInitialWorkspaceState(new Date('2026-12-10T00:00:00.000Z')));
});

afterEach(() => {
  vi.useRealTimers();
  closeFeedView();
});

it('shows the Feed post floating outline on hover when the post has headings and jumps on click', () => {
  renderDocument(createItem());

  const hoverZone = screen.getByLabelText('Document outline hover zone');
  fireEvent.mouseEnter(hoverZone, { clientY: 120 });
  act(() => {
    vi.advanceTimersByTime(150);
  });

  const sectionButton = screen.getByRole('button', { name: 'Section One' });
  expect(sectionButton).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Detail' })).toBeInTheDocument();

  fireEvent.click(sectionButton);
  expect(revealPosition).toHaveBeenCalledTimes(1);
  expect(revealPosition.mock.calls[0]?.[0]).toBeGreaterThan(0);
});

it('does not open a floating outline when the Feed post has no section headings', () => {
  renderDocument(createItem({ content: 'Plain paragraph with no headings at all.' }));

  const hoverZone = screen.queryByLabelText('Document outline hover zone');
  if (hoverZone) {
    fireEvent.mouseEnter(hoverZone, { clientY: 120 });
    act(() => {
      vi.advanceTimersByTime(150);
    });
  }

  expect(screen.queryByRole('navigation', { name: 'Document outline' })).toBeNull();
});

it('hides the Feed floating outline when the right sidebar outline panel is already visible', () => {
  renderDocument(createItem(), false);
  expect(screen.queryByLabelText('Document outline hover zone')).toBeNull();
});

it('keeps the Feed floating and sidebar outlines in sync with the saved Topic content and clears on management page', () => {
  const topicNode = {
    anchorLink: null,
    bodyStatus: 'ready',
    content: '# Feed Article\n\n## Edited Library Heading\n\nUpdated body.',
    createdAt: '2026-12-10T00:00:00.000Z',
    id: 'topic-1',
    kind: 'topic',
    parentNodeId: null,
    reveal: null,
    review: null,
    title: 'Feed Article',
    updatedAt: '2026-12-10T00:00:00.000Z'
  } as Node;
  useWorkspaceStore.setState({
    nodeOrder: ['topic-1'],
    nodesById: { 'topic-1': topicNode },
    trashedNodeIds: []
  });

  const savedItem = createItem({ libraryState: 'saved', topicNodeId: 'topic-1' });
  renderDocument(savedItem);

  const hoverZone = screen.getByLabelText('Document outline hover zone');
  fireEvent.mouseEnter(hoverZone, { clientY: 120 });
  act(() => {
    vi.advanceTimersByTime(150);
  });
  expect(screen.getByRole('button', { name: 'Edited Library Heading' })).toBeInTheDocument();

  feedModeState.current = { current: savedItem, readerRef: { current: null } };
  openFeedView();
  const wrapper = ({ children }: { children: ReactNode }) => createElement(LocalizationProvider, null, children);
  const hook = renderHook(() => useFeedOutlineDocument(), { wrapper });
  expect(hook.result.current?.content).toContain('## Edited Library Heading');

  act(() => openFeedManagement());
  expect(hook.result.current?.content).toBe('');
});

it('suppresses Main floating outline when Feed is open while keeping Feed outline rule intact', () => {
  expect(resolveShowDocumentOutline({
    activeRightPanelId: 'outline',
    isFeedOpen: true,
    isImmersiveMode: false,
    isRightSidebarCollapsed: true
  })).toBe(false);
  expect(resolveShowDocumentOutline({
    activeRightPanelId: 'outline',
    isFeedOpen: false,
    isImmersiveMode: false,
    isRightSidebarCollapsed: true
  })).toBe(true);
});

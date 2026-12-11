import { useEffect, useRef } from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { AppearanceSettingsProvider } from '../../../features/settings/context/AppearanceSettingsProvider';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';

import { FeedDocumentColumn } from './FeedModeColumns';
import type { FeedModeValue } from './FeedModeContext';
import { closeFeedView, getActiveFeedReaderAdapter, openFeedView } from './feedViewStore';

vi.mock('./FeedModeContext', () => ({ useFeedMode: () => null }));
// Like the real editor: reports its adapter once when created and null when destroyed, not on every render.
vi.mock('../../../features/editor/components/MarkdownEditor', () => ({
  MarkdownEditor: (props: { onReady?: (adapter: EditorAdapter | null) => void; value: string }) => {
    const onReadyRef = useRef(props.onReady);
    onReadyRef.current = props.onReady;
    useEffect(() => {
      const adapter = {
        getContent: () => '',
        getScrollMetrics: () => ({ clientHeight: 400, scrollHeight: 1200, scrollTop: 0 }),
        getSelection: () => ({ from: 0, to: 0 }),
        onScroll: () => () => undefined,
        setScrollTop: vi.fn()
      } as unknown as EditorAdapter;
      onReadyRef.current?.(adapter);
      return () => onReadyRef.current?.(null);
    }, []);
    return <div data-testid="mock-markdown-editor">{props.value}</div>;
  }
}));
vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => null }));

function createItem(overrides: Partial<FeedItemWithLibraryMatch> = {}): FeedItemWithLibraryMatch {
  return {
    author: null, content: 'Body text.', contentKind: 'full', fetchedAt: '2026-12-10T10:00:00.000Z', fetchedHere: false,
    id: 'item-1', imageUrl: null, isIgnored: false, isRead: false, libraryState: 'none', publishedAt: null, readwiseNodeId: null,
    scrollRatio: null, siteName: 'Example', sourceId: 's1', summary: null, title: 'Feed Article', topicNodeId: null,
    updatedAt: '2026-12-10T10:00:00.000Z', url: 'https://example.com/a', wordCount: 2, ...overrides
  } as FeedItemWithLibraryMatch;
}

function column(item: FeedItemWithLibraryMatch) {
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
  return (
    <AppearanceSettingsProvider>
      <FeedDocumentColumn feed={feed} />
    </AppearanceSettingsProvider>
  );
}

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

afterEach(() => {
  closeFeedView();
});

it('keeps the active reader when the open post is re-read as a new object (e.g. after it is marked read)', () => {
  openFeedView();
  const view = renderWithLocalization(column(createItem()));
  expect(getActiveFeedReaderAdapter()).not.toBeNull();

  view.rerender(column(createItem({ isRead: true })));
  expect(getActiveFeedReaderAdapter()).not.toBeNull();

  view.unmount();
  expect(getActiveFeedReaderAdapter()).toBeNull();
});

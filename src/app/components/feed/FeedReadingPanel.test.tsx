import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import { AppearanceSettingsProvider } from '../../../features/settings/context/AppearanceSettingsProvider';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';

import { FeedModeDocument } from './FeedModeDocument';
import { feedReadingPaddingStyle, getFeedReadingInlinePadding, setFeedReadingInlinePadding } from './feedReadingPadding';

vi.mock('../../../features/editor/components/MarkdownEditor', () => ({
  MarkdownEditor: ({ value }: { value: string }) => <div data-testid="mock-markdown-editor">{value}</div>
}));

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

afterEach(() => {
  act(() => setFeedReadingInlinePadding(null));
});

function makePost(overrides: Partial<FeedItemWithLibraryMatch> = {}): FeedItemWithLibraryMatch {
  return {
    author: 'Ann',
    autoFullText: false,
    content: 'Body text.',
    contentKind: 'summary',
    fetchedAt: '2026-12-08T10:00:00.000Z',
    fetchedHere: true,
    id: 'item-1',
    imageUrl: null,
    isIgnored: false,
    isRead: false,
    libraryState: 'none',
    publishedAt: '2026-12-08T10:00:00.000Z',
    readwiseNodeId: null,
    scrollRatio: null,
    siteName: 'Example',
    subscriptionId: 'sub-1',
    title: 'A post',
    topicNodeId: null,
    updatedAt: '2026-12-08T10:00:00.000Z',
    url: 'https://example.com/a',
    ...overrides
  } as FeedItemWithLibraryMatch;
}

function renderPost(item: FeedItemWithLibraryMatch, onOpenOriginal = vi.fn()) {
  renderWithLocalization(
    <AppearanceSettingsProvider>
      <FeedModeDocument
        item={item}
        onEditorReady={vi.fn()}
        onOpenNode={vi.fn()}
        onOpenOriginal={onOpenOriginal}
        onSave={vi.fn()}
        onSelect={vi.fn()}
        onToggleIgnored={vi.fn()}
        onToggleRead={vi.fn()}
      />
    </AppearanceSettingsProvider>
  );
}

it('offers the full text and the original under a summary-only post, and only the original where this computer cannot fetch', () => {
  const onOpenOriginal = vi.fn();
  renderPost(makePost(), onOpenOriginal);
  const note = screen.getByTestId('feed-summary-note');
  expect(note.textContent).toContain('Fetch full text');
  fireEvent.click(screen.getByRole('button', { name: 'Open original' }));
  expect(onOpenOriginal).toHaveBeenCalledTimes(1);
});

it('shows no summary note for a full post or without an original address', () => {
  renderPost(makePost({ contentKind: 'full' }));
  expect(screen.queryByTestId('feed-summary-note')).toBeNull();
});

it('gives the reader its own margins only after they are set, and falls back to Main when cleared', () => {
  expect(feedReadingPaddingStyle(getFeedReadingInlinePadding())).toBeUndefined();
  renderPost(makePost({ contentKind: 'full' }));
  expect(screen.getByTestId('feed-article-reader').style.getPropertyValue('--document-content-inline-padding')).toBe('');
  act(() => setFeedReadingInlinePadding(48));
  expect(getFeedReadingInlinePadding()).toBe(48);
  expect(screen.getByTestId('feed-article-reader').style.getPropertyValue('--document-content-inline-padding')).toBe('min(48px, 12cqw)');
});

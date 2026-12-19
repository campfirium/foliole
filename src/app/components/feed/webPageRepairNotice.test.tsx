import { act, fireEvent, renderHook, screen, within } from '@testing-library/react';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import { clearWebPageRepairRequest, useWebPageRepairRequest } from '../../../features/webPageRepair/webPageRepairRequest';
import type { Translate } from '../../../shared/localization/LocalizationProvider';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';

import { useFeedFullTextFetch } from './feedArticleActions';
import { makeFeedModeValue } from './feedMode.testSupport';
import { FeedListColumns } from './FeedModeColumns';
import { addFeedSubscriptionWithNotice, refreshFeedSubscriptions } from './feedSubscriptionActions';
import { openFeedView } from './feedViewStore';

const repository = vi.hoisted(() => ({ addSubscription: vi.fn(), countUnread: vi.fn(), fetchFullText: vi.fn(), listSubscriptions: vi.fn(), refreshSources: vi.fn() }));
const notice = vi.hoisted(() => vi.fn());
vi.mock('../../../shared/platform/desktop/feedRepository', async (importOriginal) => ({
  ...(await importOriginal<object>()), getFeedRepository: () => repository
}));
vi.mock('../../../shared/ui/AppRuntimeNotice', async (importOriginal) => ({ ...(await importOriginal<object>()), showAppRuntimeNotice: notice }));

const t = ((key: string) => key) as unknown as Translate;
const LIST_FEED = 'https://example.com/blog#foliole-list=a.title';

beforeAll(() => preloadTranslationCatalog('en'));
beforeEach(() => {
  vi.resetAllMocks();
  repository.countUnread.mockResolvedValue(0);
  clearWebPageRepairRequest();
});

/** Uses the action of the last notice and returns the page it asked for; undefined when it had none. */
function repairedPage() {
  const action = notice.mock.lastCall?.[2] as { label: string; onSelect: () => void } | undefined;
  if (!action) return undefined;
  expect(action.label).toBe('desktop.webPageRepair.action');
  action.onSelect();
  return useWebPageRepairRequest.getState().pending;
}

it('offers the fix in the menu of a subscription that follows a page, and not for an ordinary feed', () => {
  const feed = makeFeedModeValue();
  const subscriptions = feed.model.subscriptions.map((entry) => entry.title === 'Simon Willison' ? { ...entry, feedUrl: LIST_FEED } : entry);
  act(() => openFeedView());
  renderWithLocalization(<FeedListColumns feed={{ ...feed, model: { ...feed.model, subscriptions } }} />);
  const tree = within(screen.getByTestId('feed-subscription-column'));
  fireEvent.contextMenu(tree.getByText('Probe Feed'));
  expect(screen.getByText('Unsubscribe')).toBeInTheDocument();
  expect(screen.queryByText('Fix page capture…')).not.toBeInTheDocument();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  fireEvent.contextMenu(tree.getByText('Simon Willison'));
  fireEvent.click(screen.getByText('Fix page capture…'));
  expect(useWebPageRepairRequest.getState().pending).toEqual({ kind: 'list', url: 'https://example.com/blog' });
});

it('offers the fix when a typed address cannot be subscribed to', async () => {
  repository.addSubscription.mockRejectedValue(new Error('No feed was found at this address.'));
  await addFeedSubscriptionWithNotice('example.com/blog', t);
  expect(repairedPage()).toEqual({ kind: 'list', url: 'https://example.com/blog' });
  await addFeedSubscriptionWithNotice('nothing like an address', t);
  expect(repairedPage()).toBeUndefined();
});

it('offers the fix when a page subscription fails to refresh, and not for an ordinary feed', async () => {
  repository.refreshSources.mockResolvedValue([{ error: 'No posts', sourceId: 's1' }]);
  repository.listSubscriptions.mockResolvedValue([{ feedUrl: LIST_FEED, id: 's1' }]);
  await refreshFeedSubscriptions(['s1'], t);
  expect(repairedPage()).toEqual({ kind: 'list', url: 'https://example.com/blog' });
  repository.listSubscriptions.mockResolvedValue([{ feedUrl: 'https://example.com/feed.xml', id: 's1' }]);
  await refreshFeedSubscriptions(['s1'], t);
  expect(repairedPage()).toBeUndefined();
});

it('offers the fix when the full text came out wrong, and not when the site refuses', async () => {
  const post = { id: 'post-1', url: 'https://example.com/post' } as FeedItemWithLibraryMatch;
  const { result } = renderHook(() => useFeedFullTextFetch(t));
  repository.fetchFullText.mockResolvedValue({ message: null, rule: { status: 'missed' }, status: 'updated' });
  await act(() => result.current.fetchFullText(post));
  expect(repairedPage()).toEqual({ kind: 'article', url: 'https://example.com/post' });
  repository.fetchFullText.mockResolvedValue({ message: 'No article', status: 'failed' });
  await act(() => result.current.fetchFullText(post));
  expect(repairedPage()).toEqual({ kind: 'article', url: 'https://example.com/post' });
  repository.fetchFullText.mockResolvedValue({ message: null, status: 'blocked' });
  await act(() => result.current.fetchFullText(post));
  expect(repairedPage()).toBeUndefined();
});

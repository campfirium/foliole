import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../../shared/localization/testLocalization';

const patchSubscription = vi.fn(async () => undefined);
vi.mock('./feedSubscriptionActions', async (importOriginal) => ({ ...(await importOriginal<object>()), patchSubscription }));

const { FeedSubscriptionColumn } = await import('./FeedSubscriptionColumn');

const source = (id: string, groupName: string | null) => ({
  autoFullText: false, autoFullTextPaused: false, feedUrl: `https://${id}.test/feed`, gap: null, groupName, id, lastError: null, title: id
});

beforeEach(() => {
  patchSubscription.mockClear();
  const model = { filter: 'all', groupName: null, remoteSources: [], sourceId: null, subscriptions: [source('grouped', 'News'), source('loose', null)], subscriptionsLoaded: true };
  renderWithLocalization(<FeedSubscriptionColumn collapsedGroups={new Set()} model={model as never} onToggleGroup={vi.fn()} />);
});

const frame = (label: string) => screen.getByText(label).closest('[draggable]')!;
const drag = (from: string, to: string) => {
  const dataTransfer = { setData: vi.fn() };
  fireEvent.dragStart(frame(from), { dataTransfer });
  fireEvent.dragOver(frame(to), { dataTransfer });
  fireEvent.drop(frame(to), { dataTransfer });
};

it('drags only subscriptions', () => {
  expect(frame('loose')).toHaveAttribute('draggable', 'true');
  expect(frame('News')).toHaveAttribute('draggable', 'false');
});

it('files a subscription dropped on a group or on one of its members', () => {
  drag('loose', 'News');
  drag('loose', 'grouped');
  expect(patchSubscription.mock.calls).toEqual([['loose', { groupName: 'News' }], ['loose', { groupName: 'News' }]]);
});

it('takes a subscription out of its group at the top level', () => {
  drag('grouped', 'loose');
  expect(patchSubscription).toHaveBeenCalledWith('grouped', { groupName: null });
});

it('ignores a drop on the group it is already in', () => {
  drag('grouped', 'News');
  expect(patchSubscription).not.toHaveBeenCalled();
});

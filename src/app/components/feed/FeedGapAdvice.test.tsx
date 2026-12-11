import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

import { FeedGapAdvice } from './FeedGapNote';

function source(id: string, title: string, recentCount: number | null, localOnly = false) {
  return {
    gap: recentCount === null ? null : { detectedAt: '2026-12-08T00:00:00.000Z', gapFrom: null, gapTo: null, id: `g-${id}`, recentCount, recoveredCount: 0 },
    id,
    localOnly,
    title
  } as unknown as FeedSubscription;
}

it('stays away while no subscription has an open gap', () => {
  renderWithLocalization(<FeedGapAdvice bufferEnabled={false} subscriptions={[source('a', 'Quiet', null)]} />);
  expect(screen.queryByTestId('feed-gap-advice')).toBeNull();
});

it('lists the subscriptions with gaps, the most frequent first, and offers cloud fetching', () => {
  renderWithLocalization(<FeedGapAdvice bufferEnabled={false} subscriptions={[source('a', 'Once', 1), source('b', 'Quiet', null), source('c', 'Often', 3)]} />);
  const listed = [...document.querySelectorAll('[data-feed-gap-source]')].map((element) => element.getAttribute('data-feed-gap-source'));
  expect(listed).toEqual(['c', 'a']);
  expect(screen.getByRole('button', { name: 'Go to Cloud Fetching' })).toBeTruthy();
});

it('asks to check Cloud Fetching once it is on, and names the subscriptions it does not fetch', () => {
  renderWithLocalization(<FeedGapAdvice bufferEnabled subscriptions={[source('a', 'Local', 2, true)]} />);
  expect(screen.queryByRole('button', { name: 'Go to Cloud Fetching' })).toBeNull();
  expect(screen.getByText(/check whether its last collection/)).toBeTruthy();
  expect(screen.getByText(/fetched on this computer only/)).toBeTruthy();
});

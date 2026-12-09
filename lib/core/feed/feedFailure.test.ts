import { expect, it } from 'vitest';

import { classifyFeedFailure, isEveryFeedFailing } from './feedFailure.js';
import type { FeedSubscription } from './feedSubscriptions.js';

const NOW = Date.parse('2026-12-10T00:00:00.000Z');

function sub(patch: Partial<FeedSubscription>): FeedSubscription {
  return { createdAt: '2026-11-01T00:00:00.000Z', failureCount: 0, lastError: null, lastSuccessAt: '2026-12-09T12:00:00.000Z', ...patch } as FeedSubscription;
}

it('says nothing without an error', () => {
  expect(classifyFeedFailure(sub({}), { everyFeedFailing: false, now: NOW })).toBeNull();
});

it('calls a fresh or short failure temporary', () => {
  expect(classifyFeedFailure(sub({ failureCount: 2, lastError: 'HTTP 503' }), { everyFeedFailing: false, now: NOW })).toBe('temporary');
  expect(classifyFeedFailure(sub({ failureCount: 9, lastError: 'HTTP 404', lastSuccessAt: '2026-12-08T12:00:00.000Z' }), { everyFeedFailing: false, now: NOW })).toBe('temporary');
});

it('calls repeated failures with no success for days long term', () => {
  expect(classifyFeedFailure(sub({ failureCount: 6, lastError: 'HTTP 404', lastSuccessAt: '2026-12-01T00:00:00.000Z' }), { everyFeedFailing: false, now: NOW })).toBe('longTerm');
  // Never fetched: counted from the subscription's creation.
  expect(classifyFeedFailure(sub({ failureCount: 7, lastError: 'Feed address now returns a web page.', lastSuccessAt: null }), { everyFeedFailing: false, now: NOW })).toBe('longTerm');
});

it('never blames the feed when this computer is offline or everything fails at once', () => {
  const old = { failureCount: 20, lastSuccessAt: '2026-11-01T00:00:00.000Z' };
  expect(classifyFeedFailure(sub({ ...old, lastError: 'net::ERR_INTERNET_DISCONNECTED' }), { everyFeedFailing: false, now: NOW })).toBe('temporary');
  expect(classifyFeedFailure(sub({ ...old, lastError: 'HTTP 404' }), { everyFeedFailing: true, now: NOW })).toBe('temporary');
});

it('treats everything failing as a network problem only with enough subscriptions', () => {
  const failing = sub({ lastError: 'x' });
  expect(isEveryFeedFailing([failing])).toBe(false);
  expect(isEveryFeedFailing([failing, failing, failing])).toBe(true);
  expect(isEveryFeedFailing([failing, failing, sub({})])).toBe(false);
});

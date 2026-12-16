import { beforeAll, expect, it } from 'vitest';

import type { NativeCompanionSyncEvent } from '../../lib/platform/nativeCompanionSyncContract';
import { preloadTranslationCatalog, translate } from '../shared/localization/translations';

import { isReportableSyncEvent } from './companionSyncActivityCopy';
import { formatCompanionSyncDiagnosticMessage } from './companionSyncFailureMessage';
import { resolveLastSyncRow } from './companionSyncStatusRows';

beforeAll(() => preloadTranslationCatalog('en'));

const t = translate.bind(null, 'en');
const completed = event('completed', 'completed', 'Sync fully completed; downloaded 1 topic body in this sync', '2026-12-16T07:40:00.000Z');

function event(status: NativeCompanionSyncEvent['status'], result: NonNullable<NativeCompanionSyncEvent['result']>,
  message: string, occurredAt: string): NativeCompanionSyncEvent {
  return { id: `${status}:${occurredAt}`, kind: 'run_finished', endpoint_url: 'http://peer:38641',
    message, occurred_at: occurredAt, result, status };
}

function row(syncEvents: NativeCompanionSyncEvent[]) {
  return resolveLastSyncRow({ lastSyncedAt: null, status: 'idle', syncEvents, syncProgress: null, t });
}

it.each([
  new Error('sync_round_busy'),
  new Error('framed_sync_http_409:sync_round_busy'),
  new Error('Request failed.', { cause: new Error('sync_round_busy') }),
  new Error('sync_round_expired'),
  new Error('sync_round_wait_expired')
])('keeps the last real result when a round yields to another device: %s', error => {
  const yielded = event('skipped', 'partial', formatCompanionSyncDiagnosticMessage(error), '2026-12-16T07:58:00.000Z');
  expect(isReportableSyncEvent(yielded)).toBe(false);
  expect(row([yielded, completed])).toEqual(row([completed]));
  expect(row([yielded]).detail).toBe(t('companion.sync.noSyncYet'));
});

it('still reports a skipped round with unfinished work', () => {
  const waiting = event('skipped', 'partial', 'Device changes are still waiting to sync.', '2026-12-16T07:58:00.000Z');
  expect(isReportableSyncEvent(waiting)).toBe(true);
  expect(row([waiting, completed]).detail).toBe(t('companion.sync.activity.deviceChangesWaiting'));
});

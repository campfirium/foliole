import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { DbPort } from './dbPort.js';
import type { RequestSyncDatabaseHost } from './requestSyncObjectEndpoint.js';
import { readWebDavRetryAfter, WebDavServiceBusyError } from './webDavRetryAfter.js';
import { runWithWebDavRetryAfter } from './webDavRetryAfterStore.js';

const HOUR = 60 * 60_000;

beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-12-22T00:00:00Z') }); });
afterEach(() => { vi.useRealTimers(); });

it.each([
  ['a date read by a clock that runs a day slow', 'Wed, 23 Dec 2026 00:01:00 GMT'],
  ['a delay of a year', String(365 * 24 * 60 * 60)]
])('waits at most an hour for %s', (_, header) => {
  expect(readWebDavRetryAfter(header, Date.now())).toBe(Date.now() + HOUR);
});

it('keeps a shorter wait exactly as the server asked', () => {
  expect(readWebDavRetryAfter('165', Date.now())).toBe(Date.now() + 165_000);
  expect(readWebDavRetryAfter('Tue, 22 Dec 2026 00:05:00 GMT', Date.now())).toBe(Date.now() + 5 * 60_000);
});

it('stops honoring a saved wait once the clock that recorded it is set back', async () => {
  const host = memoryHost();
  const round = (run: () => Promise<string>) => runWithWebDavRetryAfter(host, 'scope', undefined, run);
  vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
  await expect(round(async () => { throw new WebDavServiceBusyError(503, Date.now() + 60_000, undefined); })).rejects.toThrow('503');
  await expect(round(async () => 'sent')).rejects.toMatchObject({ deferred: true });

  vi.setSystemTime(new Date('2026-12-22T00:00:00Z'));
  await expect(round(async () => 'sent')).resolves.toBe('sent');
});

function memoryHost() {
  let value: string | undefined;
  const db = {
    query: async () => value === undefined ? [] : [{ value }],
    run: async (_: string, params: unknown[]) => { value = String(params[1]); return { changes: 1 }; }
  } as unknown as DbPort;
  return { readSnapshot: (read: (port: DbPort) => unknown) => read(db),
    write: (write: (port: DbPort) => unknown) => write(db) } as unknown as RequestSyncDatabaseHost;
}

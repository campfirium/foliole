import type Database from 'better-sqlite3';
import { afterEach, expect, it, vi } from 'vitest';

import { bindRejoinConnection, closeRejoinDatabases, daysAgo, deviceId, group, JOINER, leave, PROVIDER, rejoin, send,
  use } from './syncGroupMergeRejoin.testSupport.js';
import { isAwaitingMergedGroupSettings } from './syncGroupMergeState.js';

const connection = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('./connection.js', () => ({ openDatabaseConnection: () => connection.current }));
bindRejoinConnection(connection);

afterEach(() => { closeRejoinDatabases(); connection.current = null; });

/** What the provider holds once it has completed a round with the joiner at the given time. */
function providerCompletedRound(provider: Database.Database, at: string) {
  const coverage = JSON.stringify({ basis: '', cells: {
    [deviceId(PROVIDER)]: { [deviceId(JOINER)]: at }, [deviceId(JOINER)]: { [deviceId(PROVIDER)]: at } } });
  provider.prepare(`INSERT OR REPLACE INTO sync_group_metadata (key, value, updated_at)
    VALUES ('sync_group_coverage:group-1', ?, 'now')`).run(coverage);
}

const awaiting = (joiner: Database.Database) => {
  use(joiner);
  return isAwaitingMergedGroupSettings((connection.current as { driver: never }).driver, 'group-1');
};

it('settles a merge once the provider reports a round it ran with this device after the join', () => {
  const [provider, joiner] = group();
  leave(joiner, provider);
  rejoin(joiner, provider);
  send(provider, PROVIDER, joiner);
  expect(awaiting(joiner)).toBe(true);

  providerCompletedRound(provider, daysAgo(2));
  send(provider, PROVIDER, joiner);
  expect(awaiting(joiner)).toBe(true);

  providerCompletedRound(provider, new Date(Date.now() + 1_000).toISOString());
  send(provider, PROVIDER, joiner);
  expect(awaiting(joiner)).toBe(false);
});

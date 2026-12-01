import { describe, expect, it } from 'vitest';

import { parseSyncGroupRestoreBaselineNotice, settledBySyncGroupMerge } from './syncGroupMergeRestoreBaseline.js';

const JOINED = Date.parse('2026-12-01T00:00:00.000Z');
const MINUTE = 60_000;
const restore = (minutesFromJoin: number, id = 'restore-a') => ({ group_id: 'group', restore_id: id,
  restored_at: new Date(JOINED + minutesFromJoin * MINUTE).toISOString(), source_device_identity_key: 'source' });
const ledger = (restoreBaseline?: ReturnType<typeof restore> | null) => JSON.stringify({ groupId: 'group',
  committedAt: new Date(JOINED).toISOString(), ...(restoreBaseline === undefined ? {} : { restoreBaseline }) });

describe('settledBySyncGroupMerge', () => {
  it.each([
    ['the restore the approving device held', restore(-1, 'held'), restore(-1, 'held'), true],
    ['a restore older than the held one', restore(-1, 'held'), restore(-2), true],
    ['a restore published right after the join', null, restore(1), false],
    ['a restore after the held one', restore(-3, 'held'), restore(1), false],
    ['a restore after the held one from a clock five minutes slow', restore(-30, 'held'), restore(-4), false],
    ['an unheard restore dated well before the join', null, restore(-11), true]
  ])('with a baseline, settles %s: %#', (_, baseline, event, settled) => {
    expect(settledBySyncGroupMerge(ledger(baseline), event)).toBe(settled);
  });

  it.each([[restore(1), true], [restore(11), false]])('without a baseline, goes by the date alone', (event, settled) => {
    expect(settledBySyncGroupMerge(ledger(), event)).toBe(settled);
  });

  it('settles nothing for another group or without a merge', () => {
    expect(settledBySyncGroupMerge(ledger(null), { ...restore(-30), group_id: 'other' })).toBe(false);
    expect(settledBySyncGroupMerge(undefined, restore(-30))).toBe(false);
  });
});

describe('parseSyncGroupRestoreBaselineNotice', () => {
  it('tells a group that never restored from a notice that says nothing usable', () => {
    expect(parseSyncGroupRestoreBaselineNotice('{"version":1,"latest_restore":null}')).toBeNull();
    expect(parseSyncGroupRestoreBaselineNotice(JSON.stringify({ version: 1, latest_restore: restore(0) })))
      .toEqual(restore(0));
    for (const notice of ['', '{}', '{"version":1}', '{"version":2,"latest_restore":null}']) {
      expect(parseSyncGroupRestoreBaselineNotice(notice)).toBeUndefined();
    }
  });
});

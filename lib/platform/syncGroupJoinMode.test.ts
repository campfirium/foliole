import { expect, it } from 'vitest';

import { parseSyncGroupJoinMode } from './syncGroupJoinMode.js';

it.each(['merge', 'use-group', 'overwrite'])('accepts the explicit %s join mode', (mode) => {
  expect(parseSyncGroupJoinMode(mode)).toBe(mode);
});

it.each([undefined, null, 'other'])('rejects an unknown or unspecified join mode: %s', (mode) => {
  expect(() => parseSyncGroupJoinMode(mode)).toThrow('sync_group_join_mode_required');
});

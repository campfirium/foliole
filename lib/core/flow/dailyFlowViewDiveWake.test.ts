import { expect, it } from 'vitest';

import { DEFAULT_REVIEW_SCHEDULER_SETTINGS } from '../review/settings.js';

import { flowDay } from './dailyFlowPlanning.js';
import type { CycleStored, DailyFlowStore } from './dailyFlowStore.js';
import { readStoredDailyFlowView } from './dailyFlowView.js';
import type { DailyFlowViewArgs } from './dailyFlowViewContract.js';

const NOW = '2026-12-04T10:00:00.000Z';
const DUE = '2026-12-04T10:20:00.000Z';
const settings = { newDayStartsAtHour: 4, scope: '', pushQueue: DEFAULT_REVIEW_SCHEDULER_SETTINGS.pushQueue,
  dayWindow: { start: '2026-12-04T00:00:00.000Z', end: '2026-12-05T00:00:00.000Z' } };

it('wakes a dive view when a member behind the segment becomes due', async () => {
  const stored = { invalidated: false, day_key: '', revision: 1, settings_key: JSON.stringify(settings),
    session: {} } as unknown as CycleStored;
  stored.day_key = flowDay(NOW, settings as never);
  const store = {
    readState: async () => stored,
    readDiveMembers: async () => ['behind'],
    readRows: async () => [{ node_id: 'behind', active: true, order_key: 'a', ready_at_ms: Date.parse(DUE) }],
    timedRows: async () => [],
    scopedLearningSnapshot: async () => ({ nodesById: {}, nodeOrder: [] })
  } as unknown as DailyFlowStore;
  const args = { now: NOW, mode: 'recommended', includeEntries: false,
    dive: { id: 'dive', phase: 'cards', mode: 'recommended', currentNodeId: null, stopped: false,
      position: 'm', limit: 'z', revisitIds: [] } } as unknown as DailyFlowViewArgs;

  const view = await readStoredDailyFlowView(store, args, settings as never);

  expect(view).toMatchObject({ status: 'ready', nextChangeAt: DUE });
});

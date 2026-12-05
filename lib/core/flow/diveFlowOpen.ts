import type { DailyFlowOpenArgs, DailyFlowResult, DailyFlowSettings } from './dailyFlowContract.js';
import { differsFromStoredFlowWindow } from './dailyFlowDayWindow.js';
import { flowDay } from './dailyFlowPlanning.js';
import { readCurrentFlowLearning } from './dailyFlowReceipt.js';
import type { CycleStored, DailyFlowStore } from './dailyFlowStore.js';
import { openDiveCurrent } from './diveCycleFlow.js';
import { timeFlow, type FlowTiming } from './flowTiming.js';

type DiveFlowHost = {
  stored: CycleStored | null;
  prepareGlobal(args: DailyFlowOpenArgs): Promise<DailyFlowResult>;
  /** Called after the global list is settled, so nothing read before it is reused. */
  createStore(): DailyFlowStore;
  timing?: FlowTiming | undefined;
};

/** A Dive runs over today's global list, which is prepared first when today has none. */
export async function openDiveFlow(args: DailyFlowOpenArgs, settings: DailyFlowSettings, host: DiveFlowHost) {
  const { stored } = host;
  const global = stored?.day_key === flowDay(args.now, settings) && !differsFromStoredFlowWindow(stored, settings)
    ? stored.session : (await host.prepareGlobal({ now: args.now, mode: 'recommended', prepareOnly: true })).session;
  const store = host.createStore();
  const session = await timeFlow(host.timing, 'dive-choose-next', () => openDiveCurrent(store, global, args, settings));
  return { mode: args.mode, session, learning: await readCurrentFlowLearning(store, session.currentNodeId) };
}

import { commitCycleFlow } from '../../../../lib/core/flow/cycleFlowCommit';
import { openStoredDailyFlow } from '../../../../lib/core/flow/cycleFlowOpen';
import type { DailyFlowSettings } from '../../../../lib/core/flow/dailyFlowContract';
import { readDailyFlowFuture } from '../../../../lib/core/flow/dailyFlowFuture';
import { retainDailyFlowRetry, settleDailyFlowRetry } from '../../../../lib/core/flow/dailyFlowRetry';
import { isDailyFlowNoOtherTopics } from '../../../../lib/core/flow/dailyFlowSoonOutcome';
import { readStoredDailyFlowView } from '../../../../lib/core/flow/dailyFlowView';
import { openDiveFlow } from '../../../../lib/core/flow/diveFlowOpen';
import type { BrowserWorkspaceCandidate } from '../../../store/workspaceBrowserCandidate';


import { createBrowserDailyFlowStore } from './browserDailyFlowStore';
import { admitBrowserDeepDiveItems } from './browserDeepDiveAdmission';
import { saveBrowserFlowSourceSettings } from './browserFlowSourceSettings';
import type { BrowserDailyFlowRuntime } from './dailyFlowBrowserRuntime';

export function createBrowserDailyFlowRuntime(args: {
  transaction<T>(knownNodes: Record<string, unknown>, action: (candidate: BrowserWorkspaceCandidate) => Promise<T>): Promise<T>;
  settings(): DailyFlowSettings;
}): BrowserDailyFlowRuntime {
  return {
    future: (input, nodes) => args.transaction(nodes, candidate =>
      readDailyFlowFuture(createBrowserDailyFlowStore(candidate.storageGet, candidate.storageSet), input, args.settings())),
    open: (input, nodes) => args.transaction(nodes, async candidate => {
      const createStore = () => createBrowserDailyFlowStore(candidate.storageGet, candidate.storageSet);
      const settings = args.settings();
      await admit(candidate, input.now, settings);
      if (!input.dive) return openStoredDailyFlow(createStore(), input, settings);
      return openDiveFlow(input, settings, { stored: await createStore().readState(), createStore,
        prepareGlobal: global => openStoredDailyFlow(createStore(), global, settings) });
    }),
    commit: (input, nodes) => args.transaction(nodes, async candidate => {
      const retained = retainDailyFlowRetry(input);
      candidate.afterPublish(() => settleDailyFlowRetry(retained.opId));
      const settings = args.settings();
      await admit(candidate, retained.now, settings);
      return commitCycleFlow(createBrowserDailyFlowStore(candidate.storageGet, candidate.storageSet), retained, settings)
        .catch(error => {
          if (isDailyFlowNoOtherTopics(error)) settleDailyFlowRetry(retained.opId);
          throw error;
        });
    }),
    view: (input, seed, nodes) => retryChangedWorkspace(() => args.transaction(nodes, async candidate => {
      const store = createBrowserDailyFlowStore(candidate.storageGet, candidate.storageSet);
      const settings = args.settings();
      let view = await readStoredDailyFlowView(store, input, settings);
      if (view.status === 'needs-preparation') {
        const prepared = await openStoredDailyFlow(store, { now: input.now, mode: input.mode,
          seed, prepareOnly: true, startup: !seed.sessionStartedAt }, settings);
        view = await readStoredDailyFlowView(store, { ...input, mode: prepared.mode ?? input.mode }, settings);
      }
      if (view.status !== 'ready') throw new Error('daily_flow_view_unavailable');
      return { view };
    })),
    saveSourceSettings: (input, nodes) => args.transaction(nodes, candidate =>
      saveBrowserFlowSourceSettings(candidate, input, args.settings().scope ?? ''))
  };
}

const admit = (candidate: BrowserWorkspaceCandidate, now: string, settings: DailyFlowSettings) =>
  admitBrowserDeepDiveItems({ get: candidate.storageGet, set: candidate.storageSet },
    createBrowserDailyFlowStore(candidate.storageGet, candidate.storageSet), now, settings);

// A read may have to prepare the day, and nothing asks again once it loses that race, so it starts over itself.
async function retryChangedWorkspace<T>(read: () => Promise<T>, attempts = 3): Promise<T> {
  return read().catch(error => {
    if (attempts <= 1 || !(error instanceof Error) || error.message !== 'browser_workspace_changed') throw error;
    return retryChangedWorkspace(read, attempts - 1);
  });
}

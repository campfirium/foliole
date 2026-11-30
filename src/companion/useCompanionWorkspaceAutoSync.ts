import { type Dispatch, type SetStateAction, useEffect, useMemo, useRef } from 'react';

import { waitForAttachmentWorkYield } from '../../lib/core/sync/attachmentWorkBudget';
import { createMemberSyncCadence, type MemberSyncCadence } from '../../lib/core/sync/memberSyncCadence';
import type { NativeCompanionWorkspaceSyncState } from '../../lib/platform/nativeCompanionSyncContract';
import {
  readNativeAppActiveState,
  subscribeNativeAppForeground
} from '../shared/platform/appLifecycle';
import { closeCompanionDesktopSession } from '../shared/platform/companion/network/companionDesktopSession.js';
import { subscribeCompanionSyncLeftScreen } from '../shared/platform/companion/runtime/companionSyncBackgroundWork.js';
import { subscribeCompanionHighValueMutation } from '../shared/platform/companion/sync/mutation/companionSyncMutationRevision';
import type { CompanionDesktopSyncProgress } from '../shared/platform/companionDesktopSyncObjects';

import { subscribeDesktopSyncCadence } from './companionDesktopSyncCadence';
import {
  clearRetryTimer,
  createForegroundSyncRunner,
  type CompanionSyncContinuationMode,
  type CompanionWorkspaceSyncStatus,
  type ForegroundSyncReason,
  type ForegroundSyncRefs,
  type TryForegroundAutoSync
} from './companionForegroundSyncRunner';
import { loadActiveCompanionSyncRun } from './companionSyncRunOwner';
import { resolveCompanionSyncDiscoveryHint, resolveCompanionWorkspaceSyncEndpoint } from './companionWorkspaceSyncEndpoint';
import { useCompanionWebDavSendWindow } from './useCompanionWebDavSendWindow';

function useForegroundSyncRefs(isSyncGroupReady: boolean, state: NativeCompanionWorkspaceSyncState) {
  const inFlightRef = useRef(false);
  const isAppActiveRef = useRef(true);
  const isSyncGroupReadyRef = useRef(isSyncGroupReady);
  const lastCheckedAtRef = useRef(0);
  const lastForegroundAtRef = useRef(0);
  const resourceContinuationModeRef = useRef<CompanionSyncContinuationMode>('full');
  const retryAttemptRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stateRef = useRef(state);
  const refs: ForegroundSyncRefs = useMemo(() => ({
    inFlightRef,
    isAppActiveRef,
    isSyncGroupReadyRef,
    lastCheckedAtRef,
    lastForegroundAtRef,
    readAppActiveState: readNativeAppActiveState,
    resourceContinuationModeRef,
    retryAttemptRef,
    retryTimerRef,
    stateRef
  }), []);

  useEffect(() => {
    refs.isSyncGroupReadyRef.current = isSyncGroupReady;
    refs.stateRef.current = state;
  }, [isSyncGroupReady, refs, state]);

  return refs;
}

function subscribeForegroundSyncEvents(
  refs: ForegroundSyncRefs,
  cadence: MemberSyncCadence<ForegroundSyncReason>,
  cancelled: () => boolean
) {
  const unsubscribers: Array<() => void> = [];
  const keep = async (subscription: Promise<() => void>) => {
    const unsubscribe = await subscription;
    if (cancelled()) unsubscribe();
    else unsubscribers.push(unsubscribe);
  };
  void keep(subscribeNativeAppForeground(() => {
    refs.isAppActiveRef.current = true;
    cadence.updateFreshness({
      eligible: refs.isSyncGroupReadyRef.current
        && Boolean(resolveCompanionSyncDiscoveryHint(refs.stateRef.current)),
      input: 'freshness'
    });
    void cadence.requestImmediate('foreground');
  }));
  void keep(subscribeCompanionSyncLeftScreen(() => {
    void closeCompanionDesktopSession();
    refs.isAppActiveRef.current = false;
    cadence.updateFreshness({ eligible: false, input: null });
    clearRetryTimer(refs.retryTimerRef);
  }));
  unsubscribers.push(subscribeCompanionHighValueMutation(() => {
    void cadence.requestMutation('mutation');
  }));
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

function useScheduledWebDav(enabled: boolean, trySync: TryForegroundAutoSync,
  args: Pick<Parameters<TryForegroundAutoSync>[0], 'setError' | 'setState' | 'setSyncProgress' | 'setStatus' | 'state'>) {
  useCompanionWebDavSendWindow(enabled, async (signal, foregroundWebDavReceive) => {
    const active = loadActiveCompanionSyncRun();
    if (active) await active.completion.catch(() => undefined);
    if (signal.aborted || !await readNativeAppActiveState() || signal.aborted) return;
    let retryableFailure: Error | undefined;
    await trySync({ ...args, cancelled: () => signal.aborted, scheduledWebDav: true, signal, triggerReason: 'automatic',
      ...(foregroundWebDavReceive ? { foregroundWebDavReceive } : {}),
      onRetryableWebDavFailure: error => { retryableFailure = error; } });
    if (retryableFailure) throw retryableFailure;
  }, true);
}

function actualSyncTime(syncedAt: string | null) {
  const timestamp = syncedAt ? Date.parse(syncedAt) : NaN;
  return Number.isFinite(timestamp) ? { lastActualSyncAt: timestamp } : {};
}

export function useForegroundAutoSync(
  setError: (error: string | null) => void,
  setState: Dispatch<SetStateAction<NativeCompanionWorkspaceSyncState>>,
  setSyncProgress: (progress: CompanionDesktopSyncProgress | null) => void,
  setStatus: (status: CompanionWorkspaceSyncStatus) => void,
  isSyncGroupReady: boolean,
  state: NativeCompanionWorkspaceSyncState,
  tryForegroundAutoSync: TryForegroundAutoSync
) {
  const refs = useForegroundSyncRefs(isSyncGroupReady, state);
  const runForegroundSyncCheckRef = useRef<
    (reason: ForegroundSyncReason, endpointUrl?: string) => unknown
  >(() => undefined);
  const cadenceRef = useRef<MemberSyncCadence<ForegroundSyncReason> | null>(null);
  const [endpointUrl, discoveryHint] = [resolveCompanionWorkspaceSyncEndpoint(state), resolveCompanionSyncDiscoveryHint(state)];
  useScheduledWebDav(isSyncGroupReady, tryForegroundAutoSync, { setError, setState, setSyncProgress, setStatus, state });

  useEffect(() => {
    runForegroundSyncCheckRef.current('endpoint-ready');
  }, [endpointUrl, isSyncGroupReady]);

  useEffect(() => {
    let cancelled = false;
    const runForegroundSyncCheck = createForegroundSyncRunner({
      cancelled: () => cancelled,
      ...refs,
      setError,
      setState,
      setSyncProgress,
      setStatus,
      tryForegroundAutoSync
    });
    const cadence = createMemberSyncCadence<ForegroundSyncReason>({
      didSync: (result) => result === 'completed',
      getActiveRun: () => loadActiveCompanionSyncRun()?.completion ?? null,
      holdPendingMutation: waitForAttachmentWorkYield,
      run: (reason) => runForegroundSyncCheck(reason)
    });
    cadenceRef.current = cadence;
    runForegroundSyncCheckRef.current = runForegroundSyncCheck;

    runForegroundSyncCheck('endpoint-ready');
    const unsubscribe = subscribeForegroundSyncEvents(refs, cadence, () => cancelled);
    const unsubscribeChanges = isSyncGroupReady
      ? subscribeDesktopSyncCadence(cadence)
      : () => {};
    return () => {
      cancelled = true;
      cadence.stop();
      if (cadenceRef.current === cadence) cadenceRef.current = null;
      clearRetryTimer(refs.retryTimerRef);
      unsubscribe();
      unsubscribeChanges();
    };
  }, [isSyncGroupReady, refs, setError, setState, setStatus, tryForegroundAutoSync]);

  useEffect(() => {
    cadenceRef.current?.updateFreshness({
      eligible: isSyncGroupReady && refs.isAppActiveRef.current && Boolean(discoveryHint),
      input: 'freshness',
      ...actualSyncTime(state.last_synced_at)
    });
  }, [discoveryHint, endpointUrl, isSyncGroupReady, refs, state.last_synced_at]);
}

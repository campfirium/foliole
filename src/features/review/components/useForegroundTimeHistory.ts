import { useEffect, useState } from 'react';

import type { ForegroundTimeHistory } from '../../../../lib/platform/nativeForegroundTimeContract';
import { createCoalescedRefresh } from '../../../shared/lib/coalescedRefresh';
import { readNativeAppActiveState, subscribeNativeAppBackground, subscribeNativeAppForeground } from '../../../shared/platform/appLifecycle';
import { isNativeCompanionRuntime } from '../../../shared/platform/companionBootstrap';
import { subscribeForegroundTimeChanges } from '../../../shared/platform/desktop/foregroundTimeChanges';
import { loadForegroundTimeHistoryFromRuntime } from '../../../shared/platform/desktop/foregroundTimeRuntimeRepository';
import { getDemoRuntimeState } from '../../../shared/platform/runtime/demoRuntime';
import { readDemoForegroundTime } from '../model/demoReviewCalendar';

export function useForegroundTimeHistory(fromDay: string, toDay: string, today: string) {
  const [history, setHistory] = useState<ForegroundTimeHistory | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let disposed = false;
    setHistory(null);
    const load = createCoalescedRefresh(async () => {
      if (disposed) return;
      try {
        const value = getDemoRuntimeState().isDemo ? readDemoForegroundTime({ fromDay, toDay })
          : await loadForegroundTimeHistoryFromRuntime({ fromDay, toDay });
        if (!disposed) { setHistory(value); setFailed(false); }
      } catch {
        if (!disposed) setFailed(true);
      }
    });
    let active = false;
    // An inactive window reads again when it comes back, so changes are ignored until then.
    const unsubscribeChanges = subscribeForegroundTimeChanges(() => { if (active) load(); });
    load();
    const unsubscribes: (() => void)[] = [unsubscribeChanges];
    const setActive = (next: boolean) => {
      if (disposed) return;
      active = next;
      if (active) load();
    };
    const focus = () => setActive(true);
    const blur = () => setActive(false);
    if (isNativeCompanionRuntime()) {
      void Promise.all([subscribeNativeAppForeground(focus), subscribeNativeAppBackground(blur)]).then(async (handles) => {
        if (disposed) { handles.forEach((unsubscribe) => unsubscribe()); return; }
        unsubscribes.push(...handles);
        setActive(await readNativeAppActiveState());
      }).catch(() => { if (!disposed) setFailed(true); });
    } else {
      setActive(document.hasFocus());
      window.addEventListener('focus', focus);
      window.addEventListener('blur', blur);
    }
    return () => {
      disposed = true;
      unsubscribes.forEach((unsubscribe) => unsubscribe());
      window.removeEventListener('focus', focus);
      window.removeEventListener('blur', blur);
    };
  }, [fromDay, toDay, retry]);
  function duration(day: string) {
    if (day > today) return null;
    if (!history || failed || day < history.coverageFrom) return null;
    return history.days.find((entry) => entry.day === day)?.durationMs ?? 0;
  }
  return { duration, totalDurationMs: history && !failed ? history.totalDurationMs : null,
    failed, retry: () => setRetry((value) => value + 1) };
}

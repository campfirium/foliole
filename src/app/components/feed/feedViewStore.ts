import { useEffect, useState, useSyncExternalStore } from 'react';

import { setActiveWorkspaceSurfaceTarget } from '../../../features/settings/model/workspaceSurfaceScope';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { subscribeRuntimeStateChanged } from '../../../shared/platform/runtime/runtimeStateEvents';

interface FeedViewState {
  /** The Feed master switch (Settings → Feed); off hides every entry point. */
  enabled: boolean;
  /** Bumped whenever posts or their state change, so every Feed surface rereads. */
  dataRevision: number;
  /** The subscription management page is showing in the document column. */
  managing: boolean;
  open: boolean;
}

let state: FeedViewState = { dataRevision: 0, enabled: true, managing: false, open: false };
const listeners = new Set<() => void>();

function update(next: Partial<FeedViewState>) {
  state = { ...state, ...next };
  if ('open' in next) {
    setActiveWorkspaceSurfaceTarget(state.open ? 'feed' : 'main');
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function openFeedView() {
  if (state.enabled && !state.open) update({ open: true });
}

export function closeFeedView() {
  if (state.open || state.managing) update({ managing: false, open: false });
}

/** Opens Feed with the subscription management page showing. */
export function openFeedManagement() {
  if (state.enabled && (!state.open || !state.managing)) update({ managing: true, open: true });
}

export function closeFeedManagement() {
  if (state.managing) update({ managing: false });
}

export function useFeedManaging() {
  return useSyncExternalStore(subscribe, () => state.managing, () => false);
}

export function toggleFeedView() {
  if (!state.enabled) return;
  update({ managing: false, open: !state.open });
}

/** Turning Feed off leaves the Feed view at once; its data stays. */
export function setFeedEnabled(enabled: boolean) {
  if (state.enabled === enabled) return;
  update(enabled ? { enabled } : { enabled, managing: false, open: false });
}

export function isFeedEnabled() {
  return state.enabled;
}

export function useFeedEnabled() {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (loaded) return;
    setLoaded(true);
    const sync = () => {
      void getFeedRepository()?.loadFetchSettings().then((settings) => setFeedEnabled(settings.enabled)).catch(() => undefined);
    };
    sync();
    return subscribeRuntimeStateChanged('feed', sync);
  }, [loaded]);
  return useSyncExternalStore(subscribe, () => state.enabled, () => true);
}

export function notifyFeedDataChanged() {
  update({ dataRevision: state.dataRevision + 1 });
}

export function isFeedViewOpen() {
  return state.open;
}

export function useFeedViewOpen() {
  return useSyncExternalStore(subscribe, () => state.open, () => false);
}

export function useFeedDataRevision() {
  return useSyncExternalStore(subscribe, () => state.dataRevision, () => 0);
}

let runtimeRetainers = 0;
let releaseRuntimeChanges: (() => void) | null = null;

/** Posts fetched in the background (scheduled fetches) refresh every Feed surface. */
function retainRuntimeFeedChanges() {
  runtimeRetainers += 1;
  releaseRuntimeChanges ??= subscribeRuntimeStateChanged('feed', notifyFeedDataChanged);
  return () => {
    runtimeRetainers -= 1;
    if (runtimeRetainers > 0) return;
    releaseRuntimeChanges?.();
    releaseRuntimeChanges = null;
  };
}

/** Unread posts per subscription; rereads whenever Feed data changes. */
export function useFeedUnreadCounts() {
  const revision = useFeedDataRevision();
  useEffect(retainRuntimeFeedChanges, []);
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    const repository = getFeedRepository();
    if (!repository) return;
    let active = true;
    repository.countUnread().then((next) => {
      if (active) setCounts(next);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [revision]);
  return counts;
}

export function sumFeedUnreadCounts(counts: Record<string, number>) {
  return Object.values(counts).reduce((total, count) => total + count, 0);
}

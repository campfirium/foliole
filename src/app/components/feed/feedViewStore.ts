import { useEffect, useState, useSyncExternalStore } from 'react';

import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { setActiveWorkspaceSurfaceTarget } from '../../../features/settings/model/workspaceSurfaceScope';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { subscribeRuntimeStateChanged } from '../../../shared/platform/runtime/runtimeStateEvents';

export interface FeedPostOpenRequest {
  itemId: string;
  seq: number;
  sourceId: string | null;
}

interface FeedViewState {
  /** The Feed master switch (Settings → Feed); off hides every entry point. */
  enabled: boolean;
  /** Bumped whenever posts or their state change, so every Feed surface rereads. */
  dataRevision: number;
  /** The subscription management page is showing in the document column. */
  managing: boolean;
  open: boolean;
  /** Subscription whose settings the management page opens with, until it has. */
  requestedSubscriptionId: string | null;
  /** Post explicitly requested from outside Feed (e.g. global search). */
  requestedPost: FeedPostOpenRequest | null;
  /** What's New is showing. It takes the library's place the way Feed does, so the two exclude each other. */
  whatsNew: boolean;
}

let state: FeedViewState = { dataRevision: 0, enabled: true, managing: false, open: false, requestedPost: null, requestedSubscriptionId: null, whatsNew: false };
/** Feed was opened as a place to read, not for a given post, the management page or a color preview. */
let enteredToRead = false;
let postRequestSeq = 0;
let activeReaderAdapter: EditorAdapter | null = null;
const listeners = new Set<() => void>();
const beforeEnterListeners = new Set<() => void>();

export function setActiveFeedReaderAdapter(adapter: EditorAdapter | null) {
  activeReaderAdapter = adapter;
}

export function getActiveFeedReaderAdapter() {
  return (state.open && !state.managing) || state.whatsNew ? activeReaderAdapter : null;
}

function update(next: Partial<FeedViewState>) {
  state = { ...state, ...next, ...(next.open ? { whatsNew: false } : {}) };
  if ('open' in next) {
    setActiveWorkspaceSurfaceTarget(state.open ? 'feed' : 'main');
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function runBeforeEnterFeed() {
  beforeEnterListeners.forEach((listener) => listener());
}

/** Runs whenever the user actually enters Feed (not during surface color preview). */
export function registerBeforeEnterFeed(listener: () => void) {
  beforeEnterListeners.add(listener);
  return () => {
    beforeEnterListeners.delete(listener);
  };
}

export function openFeedView() {
  if (!state.enabled || state.open) return;
  runBeforeEnterFeed();
  enteredToRead = true;
  update({ open: true });
}

export function isFeedEnteredToRead() {
  return enteredToRead;
}

/** Brings the library back, from Feed or from What's New. */
export function closeFeedView() {
  enteredToRead = false;
  activeReaderAdapter = null;
  if (state.open || state.managing || state.whatsNew) update({ managing: false, open: false, whatsNew: false });
}

export function openWhatsNewView() {
  if (state.whatsNew) return;
  runBeforeEnterFeed();
  enteredToRead = false;
  activeReaderAdapter = null;
  update({ managing: false, open: false, whatsNew: true });
}

export function useWhatsNewViewOpen() {
  return useSyncExternalStore(subscribe, () => state.whatsNew, () => false);
}

/** Feed or What's New stands in front of the library, whose content stays mounted but out of reach. */
export function isLibraryCovered() {
  return state.open || state.whatsNew;
}

export function useLibraryCovered() {
  return useSyncExternalStore(subscribe, isLibraryCovered, () => false);
}

/** Temporarily swaps the Feed surface for Settings → Appearance preview without leaving Flow. */
export function previewFeedView(open: boolean) {
  if (open && !state.enabled) return;
  if (state.open === open && !state.managing) return;
  enteredToRead = false;
  update({ managing: false, open });
}

/** Opens Feed with the subscription management page showing, and one subscription's settings on it if given. */
export function openFeedManagement(subscriptionId: string | null = null) {
  if (!state.enabled) return;
  if (!state.open) runBeforeEnterFeed();
  enteredToRead = false;
  update({ managing: true, open: true, requestedSubscriptionId: subscriptionId });
}

export function clearFeedRequestedSubscription() {
  if (state.requestedSubscriptionId) update({ requestedSubscriptionId: null });
}

export function useFeedRequestedSubscriptionId() {
  return useSyncExternalStore(subscribe, () => state.requestedSubscriptionId, () => null);
}

/** Opens Feed directly on a specific post (for example from global search). */
export function openFeedPost({ itemId, sourceId }: { itemId: string; sourceId: string | null }) {
  if (!state.enabled) return false;
  if (!state.open) runBeforeEnterFeed();
  enteredToRead = false;
  postRequestSeq += 1;
  update({ managing: false, open: true, requestedPost: { itemId, seq: postRequestSeq, sourceId } });
  return true;
}

export function clearFeedRequestedPost(seq: number) {
  if (state.requestedPost?.seq === seq) update({ requestedPost: null });
}

export function useFeedRequestedPost() {
  return useSyncExternalStore(subscribe, () => state.requestedPost, () => null);
}

export function closeFeedManagement() {
  if (state.managing) update({ managing: false });
}

export function useFeedManaging() {
  return useSyncExternalStore(subscribe, () => state.managing, () => false);
}

export function toggleFeedView() {
  if (!state.enabled) return;
  if (!state.open) runBeforeEnterFeed();
  enteredToRead = !state.open;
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

import { useEffect, useState, useSyncExternalStore } from 'react';

import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';

interface FeedViewState {
  /** Bumped whenever posts or their state change, so every Feed surface rereads. */
  dataRevision: number;
  open: boolean;
}

let state: FeedViewState = { dataRevision: 0, open: false };
const listeners = new Set<() => void>();

function update(next: Partial<FeedViewState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function openFeedView() {
  if (!state.open) update({ open: true });
}

export function closeFeedView() {
  if (state.open) update({ open: false });
}

export function toggleFeedView() {
  update({ open: !state.open });
}

export function notifyFeedDataChanged() {
  update({ dataRevision: state.dataRevision + 1 });
}

export function useFeedViewOpen() {
  return useSyncExternalStore(subscribe, () => state.open, () => false);
}

export function useFeedDataRevision() {
  return useSyncExternalStore(subscribe, () => state.dataRevision, () => 0);
}

/** Unread posts per subscription; rereads whenever Feed data changes. */
export function useFeedUnreadCounts() {
  const revision = useFeedDataRevision();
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

import { useEffect, useState } from 'react';

import type { FeedSourceItemStats } from '../../../../lib/core/feed/feedStore';
import type { CloudFetchingSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';

import { useFeedDataRevision } from './feedViewStore';

/** The cloud fetching settings as the management page and the edit form read them; null until loaded. */
export function useCloudFetchingView() {
  const [view, setView] = useState<CloudFetchingSettingsView | null>(null);
  useEffect(() => {
    let active = true;
    void getFeedRepository()?.loadCloudFetchingSettings().then((next) => {
      if (active) setView(next);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return view;
}

/** Post count and newest post time per subscription; rereads whenever Feed data changes. */
export function useFeedItemStats() {
  const revision = useFeedDataRevision();
  const [stats, setStats] = useState<Record<string, FeedSourceItemStats>>({});
  useEffect(() => {
    let active = true;
    void getFeedRepository()?.countItems().then((next) => {
      if (active) setStats(next);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [revision]);
  return stats;
}

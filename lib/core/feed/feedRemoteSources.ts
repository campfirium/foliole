import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import { readFeedHandoff } from './feedHandoff.js';
import { readFeedFetcherIdentity } from './feedSubscriptions.js';

/** A subscription another computer fetches, as this one sees it: no address, no fetch settings. */
export interface FeedRemoteSource {
  id: string;
  title: string;
  siteUrl: string | null;
  iconData: string | null;
  groupName: string | null;
  fetcherDeviceKey: string | null;
  fetcherDeviceName: string | null;
  /** The fetching computer left the sync group (or is unknown here): nothing new will arrive until someone takes over. */
  fetcherGone: boolean;
  /** This computer asked to take over and is waiting for the fetcher to answer. */
  handoffRequested: boolean;
}

interface Row {
  fetcher_device_key: string | null;
  fetcher_device_name: string | null;
  fetcher_state: string | null;
  group_name: string | null;
  icon_data: string | null;
  id: string;
  site_url: string | null;
  title: string;
}

export function listFeedRemoteSources(sqlite: DatabaseMigrationTarget): FeedRemoteSource[] {
  const hasDevices = sqlite.prepare("SELECT 1 FROM main.sqlite_master WHERE type = 'table' AND name = 'sync_group_devices'").all().length > 0;
  const fetcherState = hasDevices
    ? `(SELECT d.state FROM main.sync_group_devices d WHERE d.device_identity_key = s.fetcher_device_key
        ORDER BY CASE d.state WHEN 'active' THEN 0 ELSE 1 END LIMIT 1)`
    : 'NULL';
  const rows = sqlite.prepare(`SELECT s.id, s.title, s.site_url, s.icon_data, s.group_name, s.fetcher_device_key, s.fetcher_device_name,
      ${fetcherState} AS fetcher_state
    FROM feed.feed_sources s WHERE NOT EXISTS (SELECT 1 FROM main.feed_subscriptions l WHERE l.id = s.id)
    ORDER BY s.title COLLATE NOCASE, s.id`).all() as Row[];
  const me = readFeedFetcherIdentity(sqlite).deviceKey;
  return rows.filter((row) => row.fetcher_device_key !== me || me === null).map((row) => {
    const handoff = readFeedHandoff(sqlite, row.id);
    return {
      fetcherDeviceKey: row.fetcher_device_key,
      fetcherDeviceName: row.fetcher_device_name,
      fetcherGone: row.fetcher_state !== 'active',
      groupName: row.group_name,
      handoffRequested: handoff?.requester_key === me && me !== null,
      iconData: row.icon_data,
      id: row.id,
      siteUrl: row.site_url,
      title: row.title
    };
  });
}

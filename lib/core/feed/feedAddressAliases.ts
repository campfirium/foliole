import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import { webListFragment } from './webListRule.js';

// Addresses a subscription was known by before it moved, so a list that still names one is not added twice.
// Only this computer needs them: an optional table of the attached Feed database, outside its schema version
// so that an older app can still open the file.
const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS feed.feed_address_aliases (
  url TEXT PRIMARY KEY,
  source_id TEXT NOT NULL
) WITHOUT ROWID`;

/**
 * The spellings that name the same feed: http or https, with or without the closing slash. A list of posts
 * on a page is a subscription of its own, apart from the page's feed and its other lists.
 */
export function feedAddressVariants(feedUrl: string) {
  const variants = new Set([feedUrl]);
  let url: URL;
  try {
    url = new URL(feedUrl);
  } catch {
    return [...variants];
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return [...variants];
  const list = webListFragment(feedUrl);
  const path = url.pathname.replace(/\/+$/, '');
  for (const protocol of ['https:', 'http:']) {
    for (const pathname of [path, `${path}/`]) {
      const authority = url.username ? `${url.username}${url.password ? `:${url.password}` : ''}@${url.host}` : url.host;
      variants.add(`${protocol}//${authority}${pathname || (url.search ? '/' : '')}${url.search}${list}`);
    }
  }
  return [...variants];
}

export function rememberFeedAddress(sqlite: DatabaseMigrationTarget, sourceId: string, feedUrl: string) {
  sqlite.exec(CREATE_TABLE);
  sqlite.prepare('INSERT OR REPLACE INTO feed.feed_address_aliases (url, source_id) VALUES (?, ?)').run(feedUrl, sourceId);
}

export function findFeedSourceByFormerAddress(sqlite: DatabaseMigrationTarget, feedUrl: string) {
  sqlite.exec(CREATE_TABLE);
  const variants = feedAddressVariants(feedUrl);
  const row = sqlite.prepare(`SELECT source_id FROM feed.feed_address_aliases WHERE url IN (${variants.map(() => '?').join(', ')})`)
    .all(...variants)[0] as { source_id: string } | undefined;
  return row?.source_id ?? null;
}

export function forgetFeedAddresses(sqlite: DatabaseMigrationTarget, sourceId: string) {
  sqlite.exec(CREATE_TABLE);
  sqlite.prepare('DELETE FROM feed.feed_address_aliases WHERE source_id = ?').run(sourceId);
}

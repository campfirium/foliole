import { classifyAttachmentBytes } from '../../platform/attachmentByteClassification.js';
import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import { recordFeedSyncChange } from './feedSyncLocalState.js';

/** A site icon travels inside the subscription's sync record, so it stays small. */
export const FEED_ICON_MAX_BYTES = 16 * 1024;
/** A found icon is kept for a month; a missing one is looked for again after a week. */
export const FEED_ICON_REFRESH_MS = 30 * 24 * 60 * 60 * 1000;
export const FEED_ICON_RETRY_MS = 7 * 24 * 60 * 60 * 1000;

function attr(tag: string, name: string) {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? '';
}

/**
 * Icon addresses a home page declares (`<link rel="icon">`, `apple-touch-icon`), best first,
 * then the conventional `/favicon.ico` on the same site. Only http(s) addresses are kept.
 */
export function feedIconCandidates(html: string, pageUrl: string) {
  const declared: { href: string; rank: number }[] = [];
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = attr(match[0], 'rel').toLowerCase().split(/\s+/);
    const href = attr(match[0], 'href');
    if (!href || !rel.some((value) => value === 'icon' || value === 'apple-touch-icon' || value === 'shortcut')) continue;
    const size = Number.parseInt(attr(match[0], 'sizes'), 10);
    // A 32-64px icon draws best at this size; very large ones rarely fit the size cap.
    const rank = rel.includes('apple-touch-icon') ? 2 : Number.isFinite(size) && size >= 32 && size <= 64 ? 0 : 1;
    declared.push({ href: href.replace(/&amp;/g, '&'), rank });
  }
  const urls: string[] = [];
  for (const { href } of declared.sort((left, right) => left.rank - right.rank)) {
    try {
      const resolved = new URL(href, pageUrl);
      if (/^https?:$/.test(resolved.protocol) && !urls.includes(resolved.toString())) urls.push(resolved.toString());
    } catch {
      // An unreadable address reads as none.
    }
  }
  try {
    const fallback = new URL('/favicon.ico', pageUrl).toString();
    if (!urls.includes(fallback)) urls.push(fallback);
  } catch {
    // No usable page address: nothing to fall back to.
  }
  return urls;
}

function sniffImageType(bytes: Uint8Array) {
  const at = (index: number) => bytes[index] ?? 0;
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return 'image/png';
  if (at(0) === 0xff && at(1) === 0xd8) return 'image/jpeg';
  if (at(0) === 0x47 && at(1) === 0x49 && at(2) === 0x46) return 'image/gif';
  if (at(0) === 0 && at(1) === 0 && at(2) === 1 && at(3) === 0) return 'image/x-icon';
  if (at(0) === 0x52 && at(1) === 0x49 && at(8) === 0x57 && at(9) === 0x45) return 'image/webp';
  const classified = classifyAttachmentBytes(bytes);
  if (classified === 'image/avif' || classified === 'image/bmp') return classified;
  const head = new TextDecoder().decode(bytes.slice(0, 512)).toLowerCase();
  return head.includes('<svg') ? 'image/svg+xml' : null;
}

/** The icon as a `data:` URI, or null when it is not a small, recognisable image. */
export function feedIconDataUri(bytes: Uint8Array) {
  if (bytes.byteLength === 0 || bytes.byteLength > FEED_ICON_MAX_BYTES) return null;
  const type = sniffImageType(bytes);
  if (!type) return null;
  if (type === 'image/svg+xml' && /<script|onload\s*=|<foreignObject/i.test(new TextDecoder().decode(bytes))) return null;
  return `data:${type};base64,${btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))}`;
}

/** Whether this computer should look for the subscription's icon now. */
export function feedIconNeedsCheck(sqlite: DatabaseMigrationTarget, id: string, now: number) {
  const row = sqlite.prepare('SELECT icon_data, icon_checked_at FROM feed.feed_sources WHERE id = ?').all(id)[0] as
    { icon_checked_at: string | null; icon_data: string | null } | undefined;
  if (!row) return false;
  const checked = row.icon_checked_at ? Date.parse(row.icon_checked_at) : Number.NaN;
  if (Number.isNaN(checked)) return true;
  return now - checked >= (row.icon_data ? FEED_ICON_REFRESH_MS : FEED_ICON_RETRY_MS);
}

/** Stores what the look-up found; a found icon replaces the old one and is synced, a miss only postpones the next look. */
export function saveFeedIcon(sqlite: DatabaseMigrationTarget, id: string, iconData: string | null, now: string) {
  const row = sqlite.prepare('SELECT icon_data FROM feed.feed_sources WHERE id = ?').all(id)[0] as { icon_data: string | null } | undefined;
  if (!row) return;
  sqlite.prepare('UPDATE feed.feed_sources SET icon_checked_at = ? WHERE id = ?').run(now, id);
  if (iconData && iconData !== row.icon_data) {
    sqlite.prepare('UPDATE feed.feed_sources SET icon_data = ? WHERE id = ?').run(iconData, id);
    recordFeedSyncChange(sqlite, 'feed_source', id, now);
  }
}

/** Icons of this computer's own subscriptions, by subscription id; empty when the Feed database is not attached yet. */
export function listFeedIcons(sqlite: DatabaseMigrationTarget) {
  const attached = (sqlite.prepare('PRAGMA database_list').all() as { name?: unknown }[]).some((row) => row.name === 'feed');
  const icons = new Map<string, string>();
  if (!attached) return icons;
  for (const row of sqlite.prepare('SELECT id, icon_data FROM feed.feed_sources WHERE icon_data IS NOT NULL').all() as { icon_data: string; id: string }[]) {
    icons.set(row.id, row.icon_data);
  }
  return icons;
}

import type { FeedGapNotice } from '../../../../lib/core/feed/feedGaps';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { OpmlFeedEntry } from '../../../../lib/core/feed/opml';
import type { Translate } from '../../../shared/localization/LocalizationProvider';

export interface OpmlImportRow {
  entry: OpmlFeedEntry;
  /** Already subscribed under this address: shown, not selectable. */
  existing: boolean;
}

/** Preview rows for an OPML file: new feeds start selected, ones already subscribed are marked. */
export function planOpmlImport(entries: OpmlFeedEntry[], subscriptions: FeedSubscription[]) {
  const subscribed = new Set(subscriptions.map((subscription) => subscription.feedUrl));
  return entries.map((entry): OpmlImportRow => ({ entry, existing: subscribed.has(entry.feedUrl) }));
}

// Blog hosts where the label in front of the domain is the site's own name.
const SHARED_FEED_HOSTS = new Set(['blogspot.com', 'github.io', 'substack.com', 'wordpress.com']);

/** A feed address cut down to its main domain, with an ellipsis when a path follows: "iplaysoft.com", "solidot.org/…". */
export function formatFeedShortAddress(feedUrl: string) {
  if (!URL.canParse(feedUrl)) return feedUrl;
  const { hostname, pathname, search } = new URL(feedUrl);
  const labels = hostname.split('.');
  const lastTwo = labels.slice(-2).join('.');
  // "example.com.cn" keeps three labels; an IP address is left whole.
  const countrySuffix = /^(ac|co|com|edu|gov|net|org)\.[a-z]{2}$/.test(lastTwo);
  const keep = /^[\d.]+$/.test(hostname) ? labels.length : countrySuffix || SHARED_FEED_HOSTS.has(lastTwo) ? 3 : 2;
  const domain = labels.slice(-keep).join('.').replace(/^www\./, '');
  return pathname === '/' && !search ? domain : `${domain}/…`;
}

export function initialOpmlSelection(rows: OpmlImportRow[]) {
  return new Set(rows.filter((row) => !row.existing).map((row) => row.entry.feedUrl));
}

/** "Off", "15 minutes", "1 hour", "1 day"… */
export function formatFeedInterval(t: Translate, minutes: number) {
  if (minutes === 0) return t('desktop.feed.interval.off');
  if (minutes % 1440 === 0) return t('desktop.feed.interval.days', { count: minutes / 1440 });
  if (minutes % 60 === 0) return t('desktop.feed.interval.hours', { count: minutes / 60 });
  return t('desktop.feed.interval.minutes', { count: minutes });
}

/** Locale-independent compact interval tag for the management row: "Manual", "15m", "1h", "1d". */
export function formatFeedShortInterval(minutes: number) {
  if (minutes === 0) return 'Manual';
  if (minutes % 1440 === 0) return `${minutes / 1440}d`;
  if (minutes % 60 === 0) return `${minutes / 60}h`;
  return `${minutes}m`;
}

/** "3 minutes ago", "yesterday"…; empty when the time is missing. */
export function formatFeedRelativeTime(value: string | null, locale: string, now: number) {
  const at = value ? Date.parse(value) : Number.NaN;
  if (Number.isNaN(at)) return '';
  const seconds = Math.round((at - now) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [['day', 86400], ['hour', 3600], ['minute', 60]];
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  }
  return format.format(0, 'second');
}

/** When the newest post came out, as a locale-independent compact age ("<1m", "5m", "12h", "5d", "7M", "6y"); "—" when there are no posts. */
export function formatFeedLastPost(value: string | null, _locale: string, now: number) {
  const at = value ? Date.parse(value) : Number.NaN;
  if (Number.isNaN(at)) return '—';
  const seconds = Math.max(0, Math.floor((now - at) / 1000));
  if (seconds < 60) return '<1m';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  const days = Math.floor(seconds / 86400);
  if (days < 30) return `${days}d`;
  if (days < 365) return `${Math.min(11, Math.floor(days / 30))}M`;
  return `${Math.floor(days / 365)}y`;
}

/** Whole days a gap spans, when both ends are dated; at least one. */
export function feedGapDays(gap: FeedGapNotice) {
  if (!gap.gapFrom || !gap.gapTo) return null;
  const span = Date.parse(gap.gapTo) - Date.parse(gap.gapFrom);
  if (!Number.isFinite(span) || span <= 0) return null;
  return Math.max(1, Math.round(span / 86_400_000));
}

/** "About 3 days of posts may be missing" for the left column's hover text. */
export function feedGapShortText(t: Translate, gap: FeedGapNotice) {
  const days = feedGapDays(gap);
  return days === null ? t('desktop.feed.gap.short') : t('desktop.feed.gap.shortDays', { count: days });
}

export type FeedSubscriptionStatus =
  | { kind: 'failing'; message: string; since: string | null }
  | { kind: 'ok'; lastSuccessAt: string | null };

export function feedSubscriptionStatus(subscription: FeedSubscription): FeedSubscriptionStatus {
  if (subscription.lastError) return { kind: 'failing', message: subscription.lastError, since: subscription.lastAttemptAt };
  return { kind: 'ok', lastSuccessAt: subscription.lastSuccessAt };
}

/** Subscriptions with an open gap for the advice on the management page, the most frequent first. */
export function feedGapAdviceSources(subscriptions: FeedSubscription[]) {
  return subscriptions
    .filter((subscription) => subscription.gap)
    .sort((left, right) => (right.gap!.recentCount - left.gap!.recentCount) || left.title.localeCompare(right.title));
}

/** The buffer's state as the management page reads it. */
export interface CloudFetchingHealth {
  backlog: boolean;
  cloudFailingSourceIds: string[];
  enabled: boolean;
  stalled: boolean;
  storageFull: boolean;
}

/** Warnings shown under the buffer's last collection, most urgent first; none while it is off. */
export function cloudFetchingNotices(view: CloudFetchingHealth) {
  if (!view.enabled) return [];
  const notices: ('backlog' | 'stalled' | 'storageFull')[] = [];
  if (view.stalled) notices.push('stalled');
  if (view.storageFull) notices.push('storageFull');
  if (view.backlog) notices.push('backlog');
  return notices;
}

/**
 * The buffer keeps failing to fetch this feed while this computer fetches it
 * fine, so the site most likely turns Cloudflare away: offer to keep it here.
 */
export function cloudFetchingCannotFetch(subscription: FeedSubscription, view: CloudFetchingHealth | null) {
  if (!view?.enabled || subscription.localOnly) return false;
  if (subscription.lastError !== null || subscription.lastSuccessAt === null) return false;
  return view.cloudFailingSourceIds.includes(subscription.id);
}

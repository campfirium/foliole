import { canonicalWebLinkSource } from '../../lib/core/import/webLinkLibraryMatch.js';

import type { WebPage } from './webPageRead.js';

const PAGE_KEPT_MS = 10 * 60_000;

const kept = new Map<string, { page: WebPage; timer: NodeJS.Timeout }>();
/** Addresses whose page was dropped, so that a download in its place is never taken for what the user saw. */
const expired = new Set<string>();

function expire(source: string) {
  clearTimeout(kept.get(source)?.timer);
  kept.delete(source);
  expired.add(source);
}

function keep(source: string, page: WebPage) {
  clearTimeout(kept.get(source)?.timer);
  const timer = setTimeout(() => expire(source), PAGE_KEPT_MS);
  timer.unref();
  kept.set(source, { page, timer });
  expired.delete(source);
}

/**
 * Keeps a page the user sent from the browser to have its capture fixed, until nobody has looked at it for ten
 * minutes. It can hold what only the signed-in user sees, so it stays in memory.
 */
export function keepClippedWebPage(url: string, page: WebPage) {
  keep(canonicalWebLinkSource(url), page);
}

export function readClippedWebPage(url: string): 'expired' | WebPage | null {
  const source = canonicalWebLinkSource(url);
  const page = kept.get(source)?.page;
  if (!page) return expired.has(source) ? 'expired' : null;
  keep(source, page);
  return page;
}

export function releaseClippedWebPages() {
  for (const { timer } of kept.values()) clearTimeout(timer);
  kept.clear();
  expired.clear();
}

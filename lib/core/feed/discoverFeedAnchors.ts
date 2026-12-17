/**
 * Feed addresses a web page links to in plain sight without declaring them in its head
 * (a footer "RSS" link). Only candidates: the caller still requests each one and keeps
 * the first that really is a feed.
 */
export interface FeedAnchorCandidates {
  crossSite: string[];
  sameSite: string[];
}

const MAX_SAME_SITE = 4;
const MAX_CROSS_SITE = 2;
const MAX_LABEL_LENGTH = 40;

const FEED_HOST = /^(rss|feeds?)\.|(^|\.)feedburner\.(com|google\.com)$/i;
const FEED_PATH_WORD = /(^|[/._-])(rss2?|atom|feeds?)([/._-]|$)/i;
const FEED_QUERY = /[?&](feed|format|output|type|alt)=(rss2?|atom|feed)(&|$)/i;
const COMMENT_PATH = /(^|\/)comments?(\/|$)/i;
const FEED_LABEL = /\b(rss|atom)\b|^\s*(web ?)?feed\s*$|订阅源/i;

function attribute(tag: string, name: string) {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? '';
}

function stripNonContent(html: string) {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ');
}

function plainText(inner: string) {
  return inner.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

function siteName(host: string) {
  return host.toLowerCase().replace(/^www\./, '');
}

function isSameSite(a: URL, b: URL) {
  const left = siteName(a.hostname);
  const right = siteName(b.hostname);
  return left === right || left.endsWith(`.${right}`) || right.endsWith(`.${left}`);
}

/** 0 = address and label both say feed, 1 = address, 2 = label only, null = not a feed link. */
function rank(url: URL, label: string) {
  const addressHit = FEED_HOST.test(url.hostname) || FEED_PATH_WORD.test(url.pathname) || FEED_QUERY.test(url.search);
  const labelHit = label.length > 0 && label.length <= MAX_LABEL_LENGTH && FEED_LABEL.test(label);
  if (addressHit && labelHit) return 0;
  if (addressHit) return 1;
  return labelHit ? 2 : null;
}

export function discoverFeedAnchors(html: string, pageUrl: string): FeedAnchorCandidates {
  const page = new URL(pageUrl);
  const found: { rank: number; site: boolean; url: string }[] = [];
  const seen = new Set<string>([page.toString()]);
  for (const match of stripNonContent(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const tag = match[1] ?? '';
    const href = attribute(tag, 'href').replace(/&amp;/g, '&').trim();
    if (!href || href.startsWith('#')) continue;
    let resolved: URL;
    try {
      resolved = new URL(href, page);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(resolved.protocol) || COMMENT_PATH.test(resolved.pathname)) continue;
    resolved.hash = '';
    const key = resolved.toString();
    if (seen.has(key)) continue;
    const label = [plainText(match[2] ?? ''), attribute(tag, 'aria-label'), attribute(tag, 'title')]
      .find((text) => text && FEED_LABEL.test(text) && text.length <= MAX_LABEL_LENGTH) ?? '';
    const score = rank(resolved, label);
    if (score === null) continue;
    seen.add(key);
    found.push({ rank: score, site: isSameSite(resolved, page), url: key });
  }
  found.sort((left, right) => left.rank - right.rank);
  return {
    crossSite: found.filter((entry) => !entry.site).slice(0, MAX_CROSS_SITE).map((entry) => entry.url),
    sameSite: found.filter((entry) => entry.site).slice(0, MAX_SAME_SITE).map((entry) => entry.url)
  };
}

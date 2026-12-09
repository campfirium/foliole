import {
  feedXmlChild,
  feedXmlChildren,
  feedXmlInnerSource,
  feedXmlText,
  parseFeedXml,
  type FeedXmlElement
} from './feedXml.js';

export type FeedFormat = 'rss' | 'rdf' | 'atom' | 'json';

export interface ParsedFeedItem {
  guid: string | null;
  url: string | null;
  title: string;
  /** Every author, joined with ", ". */
  author: string | null;
  /** Category / tag labels as the feed wrote them. */
  categories: string[];
  publishedAt: string | null;
  updatedAt: string | null;
  /** Untrusted HTML; sanitize before display or storage. */
  summaryHtml: string | null;
  /** Untrusted HTML; sanitize before display or storage. */
  contentHtml: string | null;
  /** True when contentHtml came from a dedicated body field, not a summary. */
  contentIsDedicated: boolean;
  imageUrl: string | null;
}

export interface ParsedFeed {
  format: FeedFormat;
  title: string;
  siteUrl: string | null;
  items: ParsedFeedItem[];
  /** Older posts: Atom / RSS `<link rel="next">` or RFC 5005 `prev-archive`, as written. */
  nextPageUrl?: string | null;
  /** The software that wrote the feed, as it names itself. */
  generator?: string | null;
}

export class FeedParseError extends Error {}

export function normalizeFeedDate(value: string | null | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const timestamp = Date.parse(trimmed);
  if (Number.isNaN(timestamp)) return null;
  return new Date(timestamp).toISOString();
}

function nonEmpty(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function plainTitle(value: string) {
  // Titles may carry escaped markup; keep only readable text.
  return value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

function firstMediaImage(item: FeedXmlElement): string | null {
  for (const child of item.children) {
    if (child.name === 'media:thumbnail' && child.attributes.url) return child.attributes.url;
    if (child.name === 'media:content' && child.attributes.url &&
      (child.attributes.medium === 'image' || /^image\//i.test(child.attributes.type ?? ''))) {
      return child.attributes.url;
    }
    if (child.name === 'media:group') {
      const nested = firstMediaImage(child);
      if (nested) return nested;
    }
    if (child.name === 'enclosure' && child.attributes.url && /^image\//i.test(child.attributes.type ?? '')) {
      return child.attributes.url;
    }
  }
  return null;
}

function joinNames(names: Array<string | null | undefined>) {
  const unique = [...new Set(names.map((name) => name?.trim().replace(/\s+/g, ' ') ?? '').filter(Boolean))];
  return unique.length > 0 ? unique.slice(0, 10).join(', ') : null;
}

function cleanLabels(labels: Array<string | null | undefined>) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const label of labels) {
    const value = label?.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    result.push(value);
    if (result.length >= 20) break;
  }
  return result;
}

function parseRssItem(item: FeedXmlElement): ParsedFeedItem {
  const guidElement = feedXmlChild(item, 'guid');
  const guid = nonEmpty(feedXmlText(guidElement));
  const link = nonEmpty(feedXmlText(feedXmlChild(item, 'link')))
    ?? (guidElement && guidElement.attributes.ispermalink !== 'false' && /^https?:\/\//i.test(guid ?? '') ? guid : null);
  const description = nonEmpty(feedXmlChild(item, 'description')?.text);
  const encoded = nonEmpty(feedXmlChild(item, 'content:encoded')?.text);
  return {
    guid: guid ?? nonEmpty(item.attributes['rdf:about']),
    url: link,
    title: plainTitle(feedXmlText(feedXmlChild(item, 'title'))),
    author: joinNames([...feedXmlChildren(item, 'dc:creator'), ...feedXmlChildren(item, 'author')].map((element) => feedXmlText(element))),
    categories: cleanLabels([...feedXmlChildren(item, 'category'), ...feedXmlChildren(item, 'dc:subject')].map((element) => feedXmlText(element))),
    publishedAt: normalizeFeedDate(feedXmlText(feedXmlChild(item, 'pubdate', 'dc:date', 'published'))),
    updatedAt: normalizeFeedDate(feedXmlText(feedXmlChild(item, 'atom:updated', 'updated'))),
    summaryHtml: encoded ? description : null,
    contentHtml: encoded ?? description,
    contentIsDedicated: !!encoded,
    imageUrl: firstMediaImage(item)
  };
}

function atomLink(element: FeedXmlElement, rel = 'alternate') {
  const links = feedXmlChildren(element, 'link');
  const match = links.find((link) => (link.attributes.rel ?? 'alternate') === rel && link.attributes.href);
  return match?.attributes.href ?? null;
}

function atomTextContent(source: string, element: FeedXmlElement | undefined) {
  if (!element) return null;
  const type = (element.attributes.type ?? 'text').toLowerCase();
  if (type === 'xhtml') return nonEmpty(feedXmlInnerSource(source, element));
  if (type === 'html' || type === 'text/html') return nonEmpty(element.text);
  const text = nonEmpty(element.text);
  return text ? escapeHtml(text) : null;
}

function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
}

function parseAtomEntry(source: string, entry: FeedXmlElement): ParsedFeedItem {
  const content = atomTextContent(source, feedXmlChild(entry, 'content'));
  const summary = atomTextContent(source, feedXmlChild(entry, 'summary'));
  const authorElements = feedXmlChildren(entry, 'author');
  const titleElement = feedXmlChild(entry, 'title');
  const title = titleElement?.attributes.type === 'xhtml'
    ? feedXmlInnerSource(source, titleElement)
    : feedXmlText(titleElement);
  return {
    guid: nonEmpty(feedXmlText(feedXmlChild(entry, 'id'))),
    url: atomLink(entry),
    title: plainTitle(title),
    author: joinNames(authorElements.map((element) => feedXmlText(feedXmlChild(element, 'name')))),
    categories: cleanLabels(feedXmlChildren(entry, 'category').map((element) => element.attributes.label ?? element.attributes.term ?? feedXmlText(element))),
    publishedAt: normalizeFeedDate(feedXmlText(feedXmlChild(entry, 'published', 'issued'))),
    updatedAt: normalizeFeedDate(feedXmlText(feedXmlChild(entry, 'updated', 'modified'))),
    summaryHtml: content ? summary : null,
    contentHtml: content ?? summary,
    contentIsDedicated: !!content,
    imageUrl: firstMediaImage(entry)
  };
}

/** The older-posts link of a feed (`atom:link` inside an RSS channel). */
function olderPageLink(element: FeedXmlElement) {
  const links = [...feedXmlChildren(element, 'link'), ...feedXmlChildren(element, 'atom:link')];
  for (const rel of ['next', 'prev-archive']) {
    const href = links.find((link) => link.attributes.rel === rel && link.attributes.href)?.attributes.href;
    if (href) return href;
  }
  return null;
}

function generatorName(element: FeedXmlElement) {
  const generator = feedXmlChild(element, 'generator');
  if (!generator) return null;
  return nonEmpty(`${feedXmlText(generator)} ${generator.attributes.uri ?? ''}`);
}

function parseXmlFeed(source: string): ParsedFeed {
  const document = parseFeedXml(source);
  const root = document.children[0];
  if (!root) throw new FeedParseError('Feed is empty.');
  if (root.name === 'feed') {
    return {
      format: 'atom',
      title: plainTitle(feedXmlText(feedXmlChild(root, 'title'))),
      siteUrl: atomLink(root),
      items: feedXmlChildren(root, 'entry').map((entry) => parseAtomEntry(source, entry)),
      nextPageUrl: olderPageLink(root),
      generator: generatorName(root)
    };
  }
  if (root.name === 'rss') {
    const channel = feedXmlChild(root, 'channel');
    if (!channel) throw new FeedParseError('RSS feed has no channel.');
    return {
      format: 'rss',
      title: plainTitle(feedXmlText(feedXmlChild(channel, 'title'))),
      siteUrl: nonEmpty(feedXmlText(feedXmlChild(channel, 'link'))),
      items: feedXmlChildren(channel, 'item').map(parseRssItem),
      nextPageUrl: olderPageLink(channel),
      generator: generatorName(channel)
    };
  }
  if (root.name === 'rdf:rdf') {
    const channel = feedXmlChild(root, 'channel');
    return {
      format: 'rdf',
      title: plainTitle(feedXmlText(channel ? feedXmlChild(channel, 'title') : undefined)),
      siteUrl: nonEmpty(feedXmlText(channel ? feedXmlChild(channel, 'link') : undefined)),
      items: feedXmlChildren(root, 'item').map(parseRssItem)
    };
  }
  throw new FeedParseError(`Unsupported feed root element <${root.name}>.`);
}

function jsonString(value: unknown) {
  return typeof value === 'string' ? nonEmpty(value) : null;
}

function parseJsonFeed(source: string): ParsedFeed {
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch {
    throw new FeedParseError('JSON Feed is not valid JSON.');
  }
  if (!data || typeof data !== 'object' || !Array.isArray((data as { items?: unknown }).items)) {
    throw new FeedParseError('JSON Feed has no items.');
  }
  const feed = data as Record<string, unknown> & { items: unknown[] };
  return {
    format: 'json',
    title: plainTitle(jsonString(feed.title) ?? ''),
    siteUrl: jsonString(feed.home_page_url),
    items: feed.items.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object').map((item) => {
      const authors = Array.isArray(item.authors) ? item.authors : item.author ? [item.author] : [];
      const authorNames = authors.map((author) => (author && typeof author === 'object' ? jsonString((author as Record<string, unknown>).name) : null));
      const tags = Array.isArray(item.tags) ? item.tags.map((tag) => (typeof tag === 'string' ? tag : null)) : [];
      const textContent = jsonString(item.content_text);
      const contentHtml = jsonString(item.content_html) ?? (textContent ? escapeHtml(textContent) : null);
      const summary = jsonString(item.summary);
      return {
        guid: item.id === undefined || item.id === null ? null : nonEmpty(String(item.id)),
        url: jsonString(item.url) ?? jsonString(item.external_url),
        title: plainTitle(jsonString(item.title) ?? ''),
        author: joinNames(authorNames),
        categories: cleanLabels(tags),
        publishedAt: normalizeFeedDate(jsonString(item.date_published)),
        updatedAt: normalizeFeedDate(jsonString(item.date_modified)),
        summaryHtml: summary && contentHtml ? escapeHtml(summary) : null,
        contentHtml: contentHtml ?? (summary ? escapeHtml(summary) : null),
        contentIsDedicated: !!contentHtml,
        imageUrl: jsonString(item.image) ?? jsonString(item.banner_image)
      };
    })
  };
}

export function parseFeed(source: string): ParsedFeed {
  const trimmed = source.replace(/^\uFEFF/, '').trimStart();
  if (trimmed.startsWith('{')) return parseJsonFeed(trimmed);
  if (!trimmed.startsWith('<')) throw new FeedParseError('Response is not a feed.');
  return parseXmlFeed(source);
}

/** Looks for `<link rel="alternate">` feed declarations in an HTML page. */
export function discoverFeedLinks(html: string, pageUrl: string) {
  const found: string[] = [];
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    const attribute = (name: string) => new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
    const relMatch = attribute('rel');
    const rel = (relMatch?.[1] ?? relMatch?.[2] ?? relMatch?.[3] ?? '').toLowerCase().split(/\s+/);
    if (!rel.includes('alternate')) continue;
    const typeMatch = attribute('type');
    const type = (typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? '').toLowerCase();
    if (!/^application\/(rss|atom|feed)\+(xml|json)$|^application\/json$/.test(type)) continue;
    const hrefMatch = attribute('href');
    const href = hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3];
    if (!href) continue;
    try {
      const resolved = new URL(href.replace(/&amp;/g, '&'), pageUrl).toString();
      if (/^https?:$/.test(new URL(resolved).protocol) && !found.includes(resolved)) found.push(resolved);
    } catch {
      // Ignore unparsable declarations.
    }
  }
  return found;
}

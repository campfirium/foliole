import { type FeedXmlElement, parseFeedXml } from './feedXml.js';

/** One subscription read from an OPML file. */
export interface OpmlFeedEntry {
  feedUrl: string;
  /** Its category attribute, else the outermost folder it sits in; null at top level. */
  groupName: string | null;
  siteUrl: string | null;
  title: string;
}

export interface OpmlExportSubscription {
  feedUrl: string;
  groupName: string | null;
  siteUrl: string | null;
  title: string;
}

export class OpmlParseError extends Error {}

function outlineTitle(outline: FeedXmlElement) {
  return (outline.attributes.title ?? outline.attributes.text ?? '').trim();
}

function httpUrl(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** The first listed category; of a slash path such as `/News/Tech`, the last segment. */
function categoryName(value: string | undefined) {
  return (value ?? '').split(',')[0]!.split('/').map((part) => part.trim()).filter(Boolean).pop() ?? null;
}

/**
 * Some readers wrap the whole export in one folder. It is not a group when the feeds
 * inside carry their own categories or folders; a folder holding only plain feeds is one.
 */
function unwrapContainer(outlines: FeedXmlElement[]) {
  const top = outlines.filter((outline) => outline.name === 'outline');
  const wrapper = top.length === 1 ? top[0]! : null;
  if (!wrapper || wrapper.attributes.xmlurl !== undefined) return outlines;
  const sorted = wrapper.children.some((child) => child.name === 'outline'
    && (child.attributes.xmlurl === undefined || categoryName(child.attributes.category) !== null));
  return sorted ? wrapper.children : outlines;
}

function collect(outlines: FeedXmlElement[], groupName: string | null, into: OpmlFeedEntry[], seen: Set<string>) {
  for (const outline of outlines) {
    if (outline.name !== 'outline') continue;
    const rawFeed = outline.attributes.xmlurl;
    if (rawFeed !== undefined) {
      const feedUrl = httpUrl(rawFeed);
      if (feedUrl && !seen.has(feedUrl)) {
        seen.add(feedUrl);
        into.push({
          feedUrl,
          groupName: categoryName(outline.attributes.category) ?? groupName,
          siteUrl: httpUrl(outline.attributes.htmlurl),
          title: outlineTitle(outline) || new URL(feedUrl).hostname
        });
      }
      continue;
    }
    // A folder: nested folders file under their outermost folder.
    collect(outline.children, groupName ?? (outlineTitle(outline) || null), into, seen);
  }
}

/** Reads the subscriptions of an OPML file; addresses other than http(s) are dropped. */
export function parseOpml(source: string): OpmlFeedEntry[] {
  let document: FeedXmlElement;
  try {
    document = parseFeedXml(source);
  } catch {
    throw new OpmlParseError('This file is not a readable OPML file.');
  }
  const opml = document.children.find((child) => child.name === 'opml');
  const body = opml?.children.find((child) => child.name === 'body');
  if (!body) throw new OpmlParseError('This file is not a readable OPML file.');
  const entries: OpmlFeedEntry[] = [];
  collect(unwrapContainer(body.children), null, entries, new Set());
  return entries;
}

function escapeAttribute(value: string) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function outlineLine(subscription: OpmlExportSubscription, indent: string) {
  const title = escapeAttribute(subscription.title);
  const site = subscription.siteUrl ? ` htmlUrl="${escapeAttribute(subscription.siteUrl)}"` : '';
  return `${indent}<outline type="rss" text="${title}" title="${title}" xmlUrl="${escapeAttribute(subscription.feedUrl)}"${site}/>`;
}

/** Writes subscriptions as OPML 2.0, one folder per group. */
export function buildOpml(subscriptions: OpmlExportSubscription[], options: { createdAt?: string; title?: string } = {}) {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    `    <title>${escapeAttribute(options.title ?? 'Foliole subscriptions')}</title>`,
    `    <dateCreated>${new Date(options.createdAt ?? Date.now()).toUTCString()}</dateCreated>`,
    '  </head>',
    '  <body>'
  ];
  const groups = new Map<string, OpmlExportSubscription[]>();
  for (const subscription of subscriptions) {
    if (!subscription.groupName) {
      lines.push(outlineLine(subscription, '    '));
      continue;
    }
    const members = groups.get(subscription.groupName) ?? [];
    members.push(subscription);
    groups.set(subscription.groupName, members);
  }
  for (const [groupName, members] of groups) {
    const name = escapeAttribute(groupName);
    lines.push(`    <outline text="${name}" title="${name}">`);
    for (const member of members) lines.push(outlineLine(member, '      '));
    lines.push('    </outline>');
  }
  lines.push('  </body>', '</opml>', '');
  return lines.join('\n');
}

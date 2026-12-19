import { parseHTML } from 'linkedom';

import { normalizeFeedDate, type ParsedFeedItem } from './parseFeed.js';
import { webLinkShape } from './webListRule.js';

export interface WebListEntry {
  publishedAt: string | null;
  title: string;
  url: string;
}

export interface WebList {
  entries: WebListEntry[];
  /** The rule that finds this list again: the shape of its addresses, or the selector that picked it. */
  shape: string;
}

export interface WebPageLists {
  lists: WebList[];
  title: string;
}

const MIN_ENTRIES = 3;
const MAX_LISTS = 4;
/** Far more than one fetch stores; keeps a selector that matches a whole archive cheap. */
const MAX_SELECTED = 300;
const MIN_TITLE = 8;
const MIN_WIDE_TITLE = 4;
/** Account links repeat beside every post and never are posts. */
const ACCOUNT_PATH = /^\/(log-?in|sign-?in|sign-?up|register|auth|account)(\/|$)/i;
const CHROME = 'nav, footer, aside, [role="navigation"], [aria-hidden="true"]';

type Node = ReturnType<typeof parseHTML>['document']['documentElement'];

interface Found extends WebListEntry {
  anchor: Node;
  inMain: boolean;
}

function textOf(node: Node | null | undefined) {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function isTitle(text: string) {
  return text.length >= (/[\u3040-\u9fff\uac00-\ud7af]/.test(text) ? MIN_WIDE_TITLE : MIN_TITLE);
}

/** The largest box around a link that holds no other link of the same list. */
function entryBox(anchor: Node, others: Set<Node>) {
  let box = anchor;
  while (box.parentElement && box.parentElement.tagName !== 'BODY') {
    const parent = box.parentElement as Node;
    if ([...parent.querySelectorAll('a[href]')].some((link) => others.has(link as Node))) break;
    box = parent;
  }
  return box;
}

const HEADING = 'h1, h2, h3, h4, h5, h6';

function linkTitle(anchor: Node) {
  return textOf(anchor.querySelector(HEADING) as Node | null) || textOf(anchor) || (anchor.getAttribute('title') ?? '').trim();
}

function siteName(host: string) {
  return host.toLowerCase().replace(/^www\./, '');
}

function collectLinks(document: ReturnType<typeof parseHTML>['document'], page: URL) {
  const byShape = new Map<string, Map<string, Found>>();
  for (const anchor of document.querySelectorAll('a[href]') as unknown as Node[]) {
    if (anchor.closest(CHROME)) continue;
    // A site header is chrome; a heading block inside one post is not.
    if (anchor.closest('header') && !anchor.closest('article, li, main')) continue;
    let url: URL;
    try {
      url = new URL(anchor.getAttribute('href') ?? '', page);
    } catch {
      continue;
    }
    url.hash = '';
    if (!/^https?:$/.test(url.protocol) || siteName(url.hostname) !== siteName(page.hostname)) continue;
    if (url.pathname === page.pathname && url.search === page.search) continue;
    if ((url.pathname === '/' && !url.search) || ACCOUNT_PATH.test(url.pathname)) continue;
    const shape = webLinkShape(url);
    const list = byShape.get(shape) ?? new Map<string, Found>();
    byShape.set(shape, list);
    const key = url.toString();
    const title = linkTitle(anchor);
    const known = list.get(key);
    // A card often links twice (picture and title): the longer text names it.
    if (!known || title.length > known.title.length) {
      list.set(key, { anchor, inMain: !!anchor.closest('main, article'), publishedAt: null, title, url: key });
    }
  }
  return byShape;
}

/** Fills in titles and dates from the box around each link. */
function describeEntries(found: Found[], pageName: string) {
  const anchors = new Set(found.map((entry) => entry.anchor));
  return found.flatMap((entry) => {
    const others = new Set([...anchors].filter((anchor) => anchor !== entry.anchor));
    const box = entryBox(entry.anchor, others);
    const title = isTitle(entry.title) ? entry.title : textOf(box.querySelector(HEADING) as Node | null);
    // A link back to the section itself is not a post.
    if (!isTitle(title) || title === pageName) return [];
    const time = box.querySelector('time') as Node | null;
    const publishedAt = normalizeFeedDate(time?.getAttribute('datetime') || textOf(time));
    return [{ publishedAt, title: title.slice(0, 300), url: entry.url }];
  });
}

/** A second set of links to the same posts (comments, votes) offers nothing new. */
function distinctLists(lists: WebList[]) {
  const titles = new Set<string>();
  return lists.filter((list) => {
    const repeated = list.entries.filter((entry) => titles.has(entry.title)).length;
    list.entries.forEach((entry) => titles.add(entry.title));
    return repeated * 2 < list.entries.length;
  });
}

/**
 * Finds the lists of posts on a page: links of the same address shape outside
 * the page chrome, each with a readable title. The likeliest list comes first.
 */
export function extractWebLists(html: string, pageUrl: string): WebPageLists {
  const { document } = parseHTML(html);
  const page = new URL(pageUrl);
  const pageTitle = textOf(document.querySelector('title') as Node | null);
  const pageName = pageTitle.split(/ [-–—|·\\] /)[0]!;
  const scored: { list: WebList; score: number }[] = [];
  for (const [shape, links] of collectLinks(document, page)) {
    if (links.size < MIN_ENTRIES) continue;
    const found = [...links.values()];
    const entries = describeEntries(found, pageName);
    if (entries.length < MIN_ENTRIES) continue;
    const length = entries.reduce((total, entry) => total + Math.min(entry.title.length, 60), 0) / entries.length;
    const main = found.some((entry) => entry.inMain) ? 1.5 : 1;
    scored.push({ list: { entries, shape }, score: Math.min(entries.length, 30) * length * main });
  }
  scored.sort((left, right) => right.score - left.score);
  return {
    lists: distinctLists(scored.map((entry) => entry.list)).slice(0, MAX_LISTS),
    title: pageTitle
  };
}

/**
 * The posts a saved CSS selector picks: every web link it matches, to any site
 * and however short its text, in page order. Finds no list when there is none.
 */
export function extractSelectedWebList(html: string, pageUrl: string, selector: string): WebPageLists {
  const { document } = parseHTML(html);
  const page = new URL(pageUrl);
  page.hash = '';
  const found = new Map<string, Node>();
  for (const anchor of document.querySelectorAll(selector) as unknown as Node[]) {
    const href = anchor.tagName === 'A' ? anchor.getAttribute('href') : null;
    if (!href || !URL.canParse(href, page)) continue;
    const url = new URL(href, page);
    url.hash = '';
    if (!/^https?:$/.test(url.protocol) || url.href === page.href) continue;
    // A card often links twice (picture and title): the longer text names it.
    const known = found.get(url.href);
    if (known ? linkTitle(anchor).length > linkTitle(known).length : found.size < MAX_SELECTED) found.set(url.href, anchor);
  }
  const anchors = new Set(found.values());
  const entries = [...found].map(([url, anchor]) => {
    const others = new Set(anchors);
    others.delete(anchor);
    const box = entryBox(anchor, others);
    const own = linkTitle(anchor);
    const title = isTitle(own) ? own : textOf(box.querySelector(HEADING) as Node | null) || own;
    const time = box.querySelector('time') as Node | null;
    return { publishedAt: normalizeFeedDate(time?.getAttribute('datetime') || textOf(time)), title: title.slice(0, 300), url };
  });
  return { lists: entries.length ? [{ entries, shape: selector }] : [], title: textOf(document.querySelector('title') as Node | null) };
}

export function webListFeedItems(list: WebList): ParsedFeedItem[] {
  return list.entries.map((entry) => ({
    author: null,
    categories: [],
    contentHtml: null,
    contentIsDedicated: false,
    guid: null,
    imageUrl: null,
    publishedAt: entry.publishedAt,
    summaryHtml: null,
    title: entry.title,
    updatedAt: null,
    url: entry.url
  }));
}

import type { PreparedImportEmbeddedImage } from '../contract.js';

import { placeUnlistedPages } from './epubImportUnlisted.js';
import { isTitleOnlyContent, normalizeSectionTitle } from './epubTitleOnlyContent.js';
import { type EpubTocEntry } from './epubToc.js';

export interface RawBookNode {
  content: string;
  degradedReason: string | null;
  embeddedImages: PreparedImportEmbeddedImage[];
  key: string;
  parentKey: string | null;
  title: string;
}

export interface SpineChapterNode extends RawBookNode {
  blank?: boolean;
  matchTitle?: string;
  href: string;
}

function stripFragment(href: string | null) {
  return href?.split('#')[0] ?? null;
}

function hasFragment(href: string | null) {
  return Boolean(href?.includes('#'));
}

function fragmentKey(href: string | null) {
  return href?.split('#')[1]?.trim() || null;
}

function findSectionHeading(lines: string[], title: string) {
  const normalizedTitle = normalizeSectionTitle(title);
  if (!normalizedTitle) {
    return null;
  }
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index]?.match(/^(#{1,6})\s+(.+)$/);
    if (match && normalizeSectionTitle(match[2] ?? '') === normalizedTitle) {
      return { index, level: match[1]?.length ?? 1 };
    }
  }
  return null;
}

function sliceMarkdownSection(content: string, title: string) {
  const lines = content.split('\n');
  const heading = findSectionHeading(lines, title);
  if (!heading) {
    return null;
  }
  let end = lines.length;
  for (let index = heading.index + 1; index < lines.length; index += 1) {
    const match = lines[index]?.match(/^(#{1,6})\s+/);
    if (match && (match[1]?.length ?? 1) <= heading.level) {
      end = index;
      break;
    }
  }
  return lines.slice(heading.index, end).join('\n').trim();
}

/** Entries sharing one unanchored file cut it between their headings, so no text falls outside them. */
function sliceSharedPage(content: string, title: string, titles: readonly string[]) {
  const lines = content.split('\n');
  const own = findSectionHeading(lines, title);
  if (!own) {
    return null;
  }
  const starts = titles.flatMap((item) => findSectionHeading(lines, item)?.index ?? []);
  const start = own.index === Math.min(...starts) ? 0 : own.index;
  const end = Math.min(lines.length, ...starts.filter((index) => index > own.index));
  return lines.slice(start, end).join('\n').trim();
}

function copyChapterNode(chapter: RawBookNode, parentKey: string | null = chapter.parentKey) {
  return {
    content: chapter.content,
    degradedReason: chapter.degradedReason,
    embeddedImages: chapter.embeddedImages,
    key: chapter.key,
    parentKey,
    title: chapter.title
  } satisfies RawBookNode;
}

function resolveUnconsumedChapter(
  chapterByHref: Map<string | null, SpineChapterNode>,
  consumedChapterKeys: Set<string>,
  href: string | null
) {
  const chapterForHref = chapterByHref.get(href) ?? chapterByHref.get(stripFragment(href)) ?? null;
  if (hasFragment(href)) {
    return chapterForHref;
  }
  if (!chapterForHref || consumedChapterKeys.has(chapterForHref.key)) {
    return null;
  }
  return chapterForHref;
}

function appendTocNode(
  nodes: RawBookNode[],
  input: {
    chapter: SpineChapterNode | null;
    entry: EpubTocEntry;
    key: string;
    parentKey: string | null;
    sharedTitles: readonly string[] | null;
    sliceByTitle: boolean;
    storeNode: (node: RawBookNode) => RawBookNode;
  }
) {
  const { chapter, entry, key, parentKey } = input;
  const fragment = fragmentKey(entry.href);
  const content = chapter && input.sliceByTitle
    ? ((input.sharedTitles
      ? sliceSharedPage(chapter.content, entry.title, input.sharedTitles)
      : sliceMarkdownSection(chapter.content, entry.title))
      ?? (normalizeSectionTitle(chapter.title) === normalizeSectionTitle(entry.title) ? chapter.content : ''))
    : (chapter?.content ?? '');
  const missingFragmentReason = chapter && fragment && !hasFragment(chapter.href) && !content
    ? `EPUB TOC fragment could not be matched: ${entry.href ?? fragment}`
    : null;
  const title = entry.title || chapter?.title || `Chapter ${nodes.length + 1}`;
  const node = input.storeNode({
    content,
    degradedReason: missingFragmentReason ?? chapter?.degradedReason ?? null,
    embeddedImages: chapter?.embeddedImages ?? [],
    key,
    parentKey,
    title
  });
  nodes.push(node);
  return node;
}

export function buildBookNodes(input: {
  chapters: SpineChapterNode[];
  coverHrefs?: ReadonlySet<string>;
  navigationHrefs?: ReadonlySet<string>;
  toc: EpubTocEntry[];
  storeNode?: (node: RawBookNode) => RawBookNode;
}) {
  const storeNode = input.storeNode ?? ((node: RawBookNode) => node);
  if (input.toc.length === 0) {
    return buildUnlistedBookNodes(input.chapters, storeNode);
  }

  const chapterHomes = new Map<string, RawBookNode>();
  const consumedChapterKeys = new Set<string>();
  const fillableNodes = new Set<RawBookNode>();
  const chapterTitles = new Map<string, string>();
  const keptIntroKeys = new Set<string>();
  const chapterByHref = indexChaptersByHref(input.chapters);
  const nodes: RawBookNode[] = [];
  const referenceTitles = collectTocTitles(input.toc, (href) => href);
  const fileReferenceTitles = collectTocTitles(input.toc, stripFragment);
  const usedKeys = new Set<string>();
  let tocIndex = 0;

  const visitEntries = (entries: EpubTocEntry[], parentKey: string | null) => {
    entries.forEach((entry) => {
      // The cover page now lives on the book node, so its own toc line has nothing left to hold.
      if (entry.children.length === 0 && input.coverHrefs?.has(stripFragment(entry.href) ?? '')) return;
      const repeatedReference = !hasFragment(entry.href) && (referenceTitles.get(entry.href)?.length ?? 0) > 1;
      const matchedChapter = repeatedReference
        ? (chapterByHref.get(entry.href) ?? chapterByHref.get(stripFragment(entry.href)) ?? null)
        : resolveUnconsumedChapter(chapterByHref, consumedChapterKeys, entry.href);
      const fragment = matchedChapter && hasFragment(entry.href) ? fragmentKey(entry.href) : null;
      // A lone anchored entry is the only name the file has, so it takes the whole page.
      const cutsFile = repeatedReference || (Boolean(fragment) && (fileReferenceTitles.get(stripFragment(entry.href))?.length ?? 0) > 1);
      const sliceByTitle = Boolean(matchedChapter && !hasFragment(matchedChapter.href) && cutsFile);
      const hasSection = Boolean(matchedChapter && sliceByTitle && sliceMarkdownSection(matchedChapter.content, entry.title));
      const preferredKey = matchedChapter && !repeatedReference && (!sliceByTitle || hasSection)
        ? (fragment ? `${matchedChapter.key}::${fragment}` : matchedChapter.key)
        : `toc-${tocIndex += 1}`;
      const key = allocateUniqueKey(preferredKey, usedKeys);
      if (matchedChapter) consumedChapterKeys.add(matchedChapter.key);
      const sharedTitles = repeatedReference ? (referenceTitles.get(entry.href) ?? []) : null;
      const node = appendTocNode(nodes, { chapter: matchedChapter, entry, key, parentKey, sharedTitles, sliceByTitle, storeNode });
      recordPlacement({ chapter: matchedChapter, chapterHomes, fillableNodes, node });
      if (matchedChapter) recordChapterBody({ chapter: matchedChapter, chapterTitles, entry, keptIntroKeys, key });
      visitEntries(entry.children, key);
    });
  };

  visitEntries(input.toc, null);
  placeUnlistedPages({
    chapterHomes,
    chapters: input.chapters,
    createNode: (page, parentKey) => storeNode(copyChapterNode({ ...page, key: allocateUniqueKey(page.key, usedKeys) }, parentKey)),
    fillableNodes,
    keptIntroKeys,
    nodes,
    skipHrefs: input.navigationHrefs ?? new Set()
  });
  for (const node of nodes) {
    emptyIfTitleOnly(node, [node.title, chapterTitles.get(node.key) ?? node.title]);
  }
  return nodes;
}

function buildUnlistedBookNodes(chapters: SpineChapterNode[], storeNode: (node: RawBookNode) => RawBookNode) {
  const usedKeys = new Set<string>();
  return chapters.filter((chapter) => !chapter.blank).map((chapter) => storeNode(emptyIfTitleOnly(
    copyChapterNode({ ...chapter, key: allocateUniqueKey(chapter.key, usedKeys) }),
    [chapter.title]
  )));
}

function indexChaptersByHref(chapters: SpineChapterNode[]) {
  const chapterByHref = new Map<string | null, SpineChapterNode>();
  for (const chapter of chapters) {
    chapterByHref.set(chapter.href, chapter);
    const baseHref = stripFragment(chapter.href);
    if (!hasFragment(chapter.href) && !chapterByHref.has(baseHref)) {
      chapterByHref.set(baseHref, chapter);
    }
  }
  return chapterByHref;
}

/** A page counts as placed once a node holds its text; a failed title slice leaves it for later. */
function recordPlacement(input: {
  chapter: SpineChapterNode | null;
  chapterHomes: Map<string, RawBookNode>;
  fillableNodes: Set<RawBookNode>;
  node: RawBookNode;
}) {
  const { chapter, node } = input;
  const holdsBody = Boolean(chapter && node.content.trim());
  if (chapter && (holdsBody || !chapter.content.trim())) input.chapterHomes.set(chapter.key, node);
  if (!holdsBody) input.fillableNodes.add(node);
}

function recordChapterBody(input: {
  chapter: SpineChapterNode;
  chapterTitles: Map<string, string>;
  entry: EpubTocEntry;
  keptIntroKeys: Set<string>;
  key: string;
}) {
  const { chapter, entry, key } = input;
  input.chapterTitles.set(key, chapter.title);
  const intro = entry.children.length > 0 ? chapter.content.trim() : '';
  if (intro && !isTitleOnlyContent(intro, [entry.title, chapter.title])) input.keptIntroKeys.add(key);
}

function emptyIfTitleOnly(node: RawBookNode, titles: string[]) {
  if (node.content && isTitleOnlyContent(node.content, titles)) node.content = '';
  return node;
}

function allocateUniqueKey(preferred: string, used: Set<string>) {
  let key = preferred;
  let suffix = 2;
  while (used.has(key)) {
    key = `${preferred}::${suffix}`;
    suffix += 1;
  }
  used.add(key);
  return key;
}

function collectTocTitles(toc: EpubTocEntry[], keyOf: (href: string) => string | null) {
  const titles = new Map<string | null, string[]>();
  const visit = (entries: EpubTocEntry[]) => entries.forEach((entry) => {
    if (entry.href) {
      const key = keyOf(entry.href);
      titles.set(key, [...(titles.get(key) ?? []), entry.title]);
    }
    visit(entry.children);
  });
  visit(toc);
  return titles;
}

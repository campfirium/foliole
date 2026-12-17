import { parse } from 'parse5';

import type { PreparedImportEmbeddedImage } from '../contract.js';
import type { PresentationMathConverter } from '../presentationMathConverter.js';

import { buildChapterMarkdown } from './epubChapterMarkdown.js';
import { collectManagedEpubImages } from './epubEmbeddedImages.js';
import {
  collectRenderableBlocks,
  countFragmentMatches,
  findBody,
  findFragmentBlockIndex,
  normalizeFragment,
  serializeBlocks
} from './epubFragmentDom.js';
import type { RawBookNode } from './epubImportTree.js';
import type { HtmlNode } from './epubParse5.js';
import type { EpubTocEntry } from './epubToc.js';

export interface FragmentSourceChapter extends RawBookNode {
  href: string;
  rawHtml: string;
}

interface FragmentChapter extends FragmentSourceChapter {
  embeddedImages: PreparedImportEmbeddedImage[];
  withoutIntro?: boolean;
}

function appendReason(current: string | null, next: string | null) {
  if (!next) return current;
  return current ? `${current}; ${next}` : next;
}

function stripFragment(href: string | null) {
  return href?.split('#')[0] ?? null;
}

function fragmentKey(href: string | null) {
  return href?.split('#')[1]?.trim() || null;
}

function entriesForChapter(toc: EpubTocEntry[], chapterHref: string) {
  const entries: EpubTocEntry[] = [];
  const visit = (items: EpubTocEntry[]) => {
    for (const item of items) {
      if (stripFragment(item.href) === chapterHref && fragmentKey(item.href)) {
        entries.push(item);
      }
      visit(item.children);
    }
  };
  visit(toc);
  return entries;
}

/** The nearest TOC ancestor of the anchorless entry for this file that points into the same file. */
function findBaseEntryAnchorParent(toc: EpubTocEntry[], chapterHref: string) {
  let found: { base: EpubTocEntry; parent: EpubTocEntry } | null = null;
  const visit = (items: EpubTocEntry[], ancestors: EpubTocEntry[]) => {
    for (const item of items) {
      if (found) return;
      if (item.href === chapterHref) {
        const parent = [...ancestors].reverse().find((ancestor) => stripFragment(ancestor.href) === chapterHref && fragmentKey(ancestor.href));
        if (parent) found = { base: item, parent };
        return;
      }
      visit(item.children, [...ancestors, item]);
    }
  };
  visit(toc, []);
  return found as { base: EpubTocEntry; parent: EpubTocEntry } | null;
}

function hasBaseEntry(toc: EpubTocEntry[], chapterHref: string) {
  let found = false;
  const visit = (items: EpubTocEntry[]) => {
    for (const item of items) {
      if (item.href === chapterHref) {
        found = true;
        return;
      }
      visit(item.children);
    }
  };
  visit(toc);
  return found;
}

function buildMissingFragmentChapter(chapter: FragmentSourceChapter, entry: EpubTocEntry, reason: string): FragmentChapter {
  return {
    content: '',
    degradedReason: reason,
    embeddedImages: [],
    href: entry.href ?? chapter.href,
    key: `${chapter.key}::${fragmentKey(entry.href) ?? entry.title}`,
    parentKey: chapter.parentKey,
    rawHtml: '',
    title: entry.title || chapter.title
  };
}

function buildFragmentChapter(input: {
  blocks: HtmlNode[];
  chapter: FragmentSourceChapter;
  degradedReason: string | null;
  entries: ReadonlyMap<string, Uint8Array>;
  entry: EpubTocEntry;
  index: number;
}): FragmentChapter {
  const html = serializeBlocks(input.blocks);
  const markdown = buildChapterMarkdown(`<body>${html}</body>`, input.entry.title || input.chapter.title, undefined, fragmentMathConverter);
  return {
    content: markdown.content,
    degradedReason: appendReason(markdown.degradedReason, input.degradedReason),
    embeddedImages: collectManagedEpubImages(markdown.content, input.chapter.href, input.entries),
    href: input.entry.href ?? input.chapter.href,
    key: `${input.chapter.key}::${fragmentKey(input.entry.href) ?? input.index}`,
    parentKey: input.chapter.parentKey,
    rawHtml: html,
    title: input.entry.title || markdown.title
  };
}

function textOf(node: HtmlNode): string {
  if (node.nodeName === '#text') return 'value' in node ? node.value.replace(/\s+/g, '') : '';
  return 'childNodes' in node ? node.childNodes.map(textOf).join('') : '';
}

/** Returns null when cutting the page at its anchors could drop text, so the page is kept whole. */
function buildIntroChapter(
  chapter: FragmentSourceChapter,
  tocEntries: EpubTocEntry[],
  entries: ReadonlyMap<string, Uint8Array>
): FragmentChapter | null {
  const body = findBody(parse(chapter.rawHtml));
  if (!body) return null;
  const blocks = collectRenderableBlocks(body.childNodes);
  if (blocks.map(textOf).join('') !== textOf(body)) return null;
  const starts = tocEntries.map((entry) => {
    const fragment = normalizeFragment(fragmentKey(entry.href) ?? '');
    return fragment ? findFragmentBlockIndex(blocks, body.childNodes, fragment) : -1;
  });
  if (starts.some((start) => start < 0)) return null;
  const html = serializeBlocks(blocks.slice(0, Math.min(...starts)));
  const markdown = html ? buildChapterMarkdown(`<body>${html}</body>`, chapter.title, undefined, fragmentMathConverter) : null;
  const content = markdown?.content ?? '';
  return {
    ...chapter,
    content,
    degradedReason: markdown?.degradedReason ?? null,
    embeddedImages: collectManagedEpubImages(content, chapter.href, entries),
    key: chapter.key,
    parentKey: chapter.parentKey,
    rawHtml: html,
    title: chapter.title,
    withoutIntro: !content
  };
}

function splitChapterByFragments(
  chapter: FragmentSourceChapter,
  tocEntries: EpubTocEntry[],
  includePreambleInFirstFragment: boolean,
  entries: ReadonlyMap<string, Uint8Array>,
  baseAfter: EpubTocEntry | null = null
) {
  const document = parse(chapter.rawHtml);
  const body = findBody(document);
  const blocks = collectRenderableBlocks(body?.childNodes ?? []);
  const located = tocEntries.map((entry) => {
    const fragment = normalizeFragment(fragmentKey(entry.href) ?? '');
    const matches = fragment ? countFragmentMatches(body?.childNodes ?? [], fragment) : 0;
    const blockIndex = fragment ? findFragmentBlockIndex(blocks, body?.childNodes ?? [], fragment) : -1;
    return { blockIndex, entry, fragment, matches };
  });

  const baseStart = resolveBaseStart(located, baseAfter);
  const findNextPhysicalBlockIndex = (blockIndex: number) => [...located.map((item) => item.blockIndex), baseStart ?? -1]
    .reduce<number | null>((next, candidate) => {
      if (candidate <= blockIndex) return next;
      return next === null ? candidate : Math.min(next, candidate);
    }, null);

  const foundIndexes = located.flatMap((item) => item.blockIndex >= 0 ? [item.blockIndex] : []);
  // With no anchor to cut at, splitting would leave every section empty and drop the page.
  if (foundIndexes.length === 0) return null;
  const firstBlockIndex = Math.min(...foundIndexes);

  const sections = located.map((item, index) => {
    if (!item.fragment || item.blockIndex < 0) {
      return buildMissingFragmentChapter(chapter, item.entry, `EPUB TOC fragment could not be matched: ${item.entry.href ?? item.fragment}`);
    }
    const nextBlockIndex = findNextPhysicalBlockIndex(item.blockIndex);
    // Text ahead of the first anchor goes to the section that physically comes first.
    const start = includePreambleInFirstFragment && item.blockIndex === firstBlockIndex ? 0 : item.blockIndex;
    const end = nextBlockIndex ?? blocks.length;
    const duplicateReason = item.matches > 1 ? `EPUB TOC fragment matched multiple anchors: ${item.entry.href}` : null;
    return buildFragmentChapter({
      blocks: blocks.slice(start, end),
      chapter,
      degradedReason: duplicateReason,
      entries,
      entry: item.entry,
      index
    });
  });
  if (baseStart === null) return { base: null, sections };
  // The parent page keeps only its own heading, like an empty intro; health checks skip it.
  const parentIndex = located.findIndex((item) => item.entry === baseAfter);
  const parentSection = sections[parentIndex];
  if (parentSection && !parentSection.content.trim()) parentSection.withoutIntro = true;
  const baseEnd = located.reduce((end, item) => item.blockIndex >= baseStart ? Math.min(end, item.blockIndex) : end, blocks.length);
  return { base: buildBaseChapter(chapter, blocks.slice(baseStart, baseEnd), entries), sections };
}

// The anchorless child starts after the block holding its parent's anchor (TOC "Part 3 > 3.1").
function resolveBaseStart(located: Array<{ blockIndex: number; entry: EpubTocEntry }>, baseAfter: EpubTocEntry | null) {
  if (!baseAfter) return null;
  const parent = located.find((item) => item.entry === baseAfter);
  return parent && parent.blockIndex >= 0 ? parent.blockIndex + 1 : null;
}

function buildBaseChapter(chapter: FragmentSourceChapter, blocks: HtmlNode[], entries: ReadonlyMap<string, Uint8Array>): FragmentChapter {
  const html = serializeBlocks(blocks);
  const markdown = html ? buildChapterMarkdown(`<body>${html}</body>`, chapter.title, undefined, fragmentMathConverter) : null;
  const content = markdown?.content ?? '';
  return {
    ...chapter,
    content,
    degradedReason: markdown?.degradedReason ?? null,
    embeddedImages: collectManagedEpubImages(content, chapter.href, entries),
    rawHtml: html,
    withoutIntro: !content
  };
}

/** The MathML converter of the split running now; splitting is synchronous, so one call owns it at a time. */
let fragmentMathConverter: PresentationMathConverter | undefined;

export function splitEpubChaptersByTocFragments(input: {
  chapters: FragmentSourceChapter[];
  entries: ReadonlyMap<string, Uint8Array>;
  mathConverter?: PresentationMathConverter | undefined;
  nonLinearHrefs?: ReadonlySet<string>;
  toc: EpubTocEntry[];
}) {
  const previousConverter = fragmentMathConverter;
  fragmentMathConverter = input.mathConverter;
  try {
    return splitChaptersByTocFragments(input);
  } finally {
    fragmentMathConverter = previousConverter;
  }
}

function splitChaptersByTocFragments(input: {
  chapters: FragmentSourceChapter[];
  entries: ReadonlyMap<string, Uint8Array>;
  nonLinearHrefs?: ReadonlySet<string>;
  toc: EpubTocEntry[];
}) {
  const chapters = input.chapters.flatMap((chapter) => {
    const tocEntries = entriesForChapter(input.toc, chapter.href);
    const keepBaseChapter = hasBaseEntry(input.toc, chapter.href);
    if (tocEntries.length === 0) return [chapter];
    const intro = keepBaseChapter ? buildIntroChapter(chapter, tocEntries, input.entries) : null;
    if (!intro && tocEntries.length <= 1) return [chapter];
    const anchorParent = intro ? findBaseEntryAnchorParent(input.toc, chapter.href)?.parent ?? null : null;
    const split = splitChapterByFragments(chapter, tocEntries, !keepBaseChapter || anchorParent !== null, input.entries, anchorParent);
    if (!split) return [chapter];
    if (split.base) return [split.base, ...split.sections];
    return keepBaseChapter ? [intro ?? chapter, ...split.sections] : split.sections;
  });
  const chapterHrefs = new Set(input.chapters.map((chapter) => chapter.href));
  const nonLinearChapters = Array.from(input.nonLinearHrefs ?? []).flatMap((href) => {
    if (chapterHrefs.has(href)) return [];
    return entriesForChapter(input.toc, href).map((entry) => ({
      content: '',
      degradedReason: `EPUB TOC target is non-linear spine item: ${entry.href ?? href}`,
      embeddedImages: [],
      href: entry.href ?? href,
      key: `non-linear::${entry.href ?? href}`,
      parentKey: null,
      rawHtml: '',
      title: entry.title
    }) satisfies FragmentChapter);
  });
  return [...chapters, ...nonLinearChapters];
}

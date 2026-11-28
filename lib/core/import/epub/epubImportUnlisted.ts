import { collectMarkdownImageReferences, parseMarkdownImageTarget } from '../markdownImageReferences.js';

import type { RawBookNode, SpineChapterNode } from './epubImportTree.js';
import { epubPath as path } from './epubPath.js';
import { isTitleOnlyContent, normalizeSectionTitle } from './epubTitleOnlyContent.js';

interface MergeTarget {
  imageDirectories: Map<string, string>;
  pages: SpineChapterNode[];
  titles: string[];
}

interface UnlistedPagesInput {
  chapterHomes: Map<string, RawBookNode>;
  chapters: SpineChapterNode[];
  createNode: (page: SpineChapterNode, parentKey: string | null) => RawBookNode;
  fillableNodes: Set<RawBookNode>;
  keptIntroKeys: ReadonlySet<string>;
  nodes: RawBookNode[];
  skipHrefs: ReadonlySet<string>;
}

function imageDestinations(content: string) {
  return collectMarkdownImageReferences(content)
    .flatMap((reference) => parseMarkdownImageTarget(reference.rawTarget)?.destination ?? []);
}

function directoryOf(chapter: SpineChapterNode) {
  return path.posix.dirname(chapter.href.split('#')[0] ?? '');
}

/** Images are looked up by their written path, so the same path from another folder cannot share a node. */
function claimImagePaths(target: MergeTarget, chapter: SpineChapterNode) {
  const directory = directoryOf(chapter);
  const destinations = imageDestinations(chapter.content);
  if (destinations.some((item) => (target.imageDirectories.get(item) ?? directory) !== directory)) return false;
  for (const item of destinations) target.imageDirectories.set(item, directory);
  return true;
}

/** Drops a first heading that only repeats the node's own name, as split files each generate one. */
function continuationOf(content: string, titles: string[]) {
  const [first = '', ...rest] = content.split('\n');
  const heading = /^#\s+(.*)$/.exec(first)?.[1];
  const repeats = heading !== undefined && titles.map(normalizeSectionTitle).includes(normalizeSectionTitle(heading));
  return (repeats ? rest.join('\n') : content).trim();
}

function writeMergedPages(node: RawBookNode, target: MergeTarget) {
  const images = new Map(node.embeddedImages.map((image) => [image.destination, image]));
  const reasons = new Set(node.degradedReason ? [node.degradedReason] : []);
  const parts = [node.content];
  for (const page of target.pages) {
    parts.push(continuationOf(page.content, target.titles));
    for (const image of page.embeddedImages) images.set(image.destination, image);
    if (page.degradedReason) reasons.add(page.degradedReason);
  }
  node.content = parts.filter((part) => part.trim()).join('\n\n');
  node.embeddedImages = [...images.values()];
  node.degradedReason = [...reasons].join('; ') || null;
}

/** A toc line with no body of its own takes the unplaced page declaring the same title. */
function fillEmptyNodesByTitle(input: UnlistedPagesInput) {
  const nodesByTitle = new Map<string, RawBookNode[]>();
  for (const node of input.nodes) {
    const title = normalizeSectionTitle(node.title);
    nodesByTitle.set(title, [...(nodesByTitle.get(title) ?? []), node]);
  }
  for (const chapter of input.chapters) {
    if (input.chapterHomes.has(chapter.key) || !chapter.content.trim()) continue;
    const matches = nodesByTitle.get(normalizeSectionTitle(chapter.matchTitle ?? chapter.title)) ?? [];
    if (matches.length !== 1) continue;
    const [node] = matches;
    if (!node || input.keptIntroKeys.has(node.key) || !input.fillableNodes.delete(node)) continue;
    node.content = chapter.content;
    node.degradedReason = chapter.degradedReason;
    node.embeddedImages = chapter.embeddedImages;
    input.chapterHomes.set(chapter.key, node);
  }
}

/**
 * The toc names only some files of the reading order. Every other page continues the node that holds the page
 * before it; pages ahead of the first named one, and pages that cannot share a node, stay on their own.
 */
function mergeUnlistedPages(input: UnlistedPagesInput) {
  const targets = new Map<RawBookNode, MergeTarget>();
  const targetFor = (node: RawBookNode) => {
    let target = targets.get(node);
    if (!target) {
      target = { imageDirectories: new Map(), pages: [], titles: [node.title] };
      targets.set(node, target);
    }
    return target;
  };
  let current: RawBookNode | null = null;
  let leadingCount = 0;

  for (const chapter of input.chapters) {
    const home = input.chapterHomes.get(chapter.key);
    if (home) {
      claimImagePaths(targetFor(home), chapter);
      targetFor(home).titles.push(chapter.title);
      current = home;
      continue;
    }
    if (chapter.blank || input.skipHrefs.has(chapter.href) || !chapter.content.trim()) continue;
    if (!current) {
      if (isTitleOnlyContent(chapter.content, [chapter.title])) continue;
      input.nodes.splice(leadingCount, 0, input.createNode(chapter, null));
      leadingCount += 1;
    } else if (claimImagePaths(targetFor(current), chapter)) {
      targetFor(current).pages.push(chapter);
    } else {
      const node: RawBookNode = input.createNode(chapter, current.parentKey);
      input.nodes.splice(input.nodes.indexOf(current) + 1, 0, node);
      claimImagePaths(targetFor(node), chapter);
      targetFor(node).titles.push(chapter.title);
      current = node;
    }
  }

  for (const [node, target] of targets) {
    if (target.pages.length > 0) writeMergedPages(node, target);
  }
}

export function placeUnlistedPages(input: UnlistedPagesInput) {
  fillEmptyNodesByTitle(input);
  mergeUnlistedPages(input);
}

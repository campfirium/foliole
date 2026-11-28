import type { PreparedImportEmbeddedImage } from '../contract.js';
import { collectMarkdownImageReferences, parseMarkdownImageTarget } from '../markdownImageReferences.js';

import type { RawBookNode } from './epubImportTree.js';
import { normalizeSectionTitle } from './epubTitleOnlyContent.js';

export interface EpubOutlineRow {
  characters: number;
  level: number;
  title: string;
}

/** `depth: null` is the default split; otherwise nothing is split below that contents level. */
export interface EpubSplitOutline {
  depth: 1 | null;
  rows: EpubOutlineRow[];
}

type RenameImage = (image: PreparedImportEmbeddedImage, destination: string) => PreparedImportEmbeddedImage;

interface MergedNode {
  images: Map<string, PreparedImportEmbeddedImage>;
  node: RawBookNode;
  parts: string[];
  reasons: Set<string>;
  sources: string[];
}

const FENCE_PATTERN = /^\s{0,3}(```|~~~)/;
const HEADING_PATTERN = /^(\s{0,3})(#{1,6})([ \t]+.*)$/;

function nodeLevels(nodes: readonly RawBookNode[]) {
  const parents = new Map(nodes.map((node) => [node.key, node.parentKey]));
  return new Map(nodes.map((node) => {
    const ancestors: string[] = [];
    for (let key: string | null = node.key; key; key = parents.get(key) ?? null) ancestors.unshift(key);
    return [node.key, ancestors] as const;
  }));
}

export function epubTreeDepth(nodes: readonly RawBookNode[]) {
  return [...nodeLevels(nodes).values()].reduce((depth, path) => Math.max(depth, path.length), 0);
}

/** Visits every line outside fenced code, where a leading `#` is a heading. */
function mapHeadingLines(content: string, map: (match: RegExpExecArray) => string) {
  let fence: string | null = null;
  return content.split('\n').map((line) => {
    const marker = FENCE_PATTERN.exec(line)?.[1];
    if (marker) {
      fence = fence === marker ? null : (fence ?? marker);
      return line;
    }
    const heading = fence ? null : HEADING_PATTERN.exec(line);
    return heading ? map(heading) : line;
  }).join('\n');
}

function shiftHeadings(content: string, shift: number) {
  if (shift <= 0) return content;
  return mapHeadingLines(content, ([, indent = '', marks = '', text = '']) =>
    `${indent}${'#'.repeat(Math.min(6, marks.length + shift))}${text}`);
}

/** A merged section keeps its own name as a heading one step below the article that receives it. */
function asSection(content: string, title: string, level: number) {
  const body = content.trim();
  const first = HEADING_PATTERN.exec(body.split('\n')[0] ?? '');
  if (first && normalizeSectionTitle(first[3] ?? '') === normalizeSectionTitle(title)) {
    return shiftHeadings(body, level - (first[2]?.length ?? level));
  }
  let top = 7;
  mapHeadingLines(body, (match) => {
    top = Math.min(top, match[2]?.length ?? top);
    return match[0];
  });
  const heading = `${'#'.repeat(level)} ${title}`;
  return body ? `${heading}\n\n${shiftHeadings(body, top > 6 ? 0 : level + 1 - top)}` : heading;
}

function sameBytes(left: Uint8Array, right: Uint8Array) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/** Images are looked up by their written path, so two different files behind one path get distinct paths. */
function claimImages(target: MergedNode, section: RawBookNode, renameImage: RenameImage) {
  const renamed = new Map<string, string>();
  for (const image of section.embeddedImages) {
    let destination = image.destination;
    let existing = target.images.get(destination);
    for (let index = 2; existing && existing !== image && !sameBytes(existing.bytes, image.bytes); index += 1) {
      destination = `merged-${index}/${image.destination}`;
      existing = target.images.get(destination);
    }
    if (destination !== image.destination) renamed.set(image.destination, destination);
    if (!existing) {
      target.images.set(destination, destination === image.destination ? image : renameImage(image, destination));
    }
  }
  return renamed;
}

function rewriteImagePaths(content: string, renamed: ReadonlyMap<string, string>) {
  if (renamed.size === 0) return content;
  let result = '';
  let end = 0;
  for (const reference of collectMarkdownImageReferences(content)) {
    const target = parseMarkdownImageTarget(reference.rawTarget);
    const destination = target ? renamed.get(target.destination) : undefined;
    if (!target || !destination) continue;
    const written = reference.rawTarget.trim().startsWith('<') ? `<${destination}>` : destination;
    const suffix = target.suffix ? ` ${target.suffix}` : '';
    result += `${content.slice(end, reference.start)}![${reference.altText}](${written}${suffix})`;
    end = reference.end;
  }
  return result + content.slice(end);
}

function appendSection(target: MergedNode, section: RawBookNode, level: number, renameImage: RenameImage) {
  if (section.degradedReason) target.reasons.add(section.degradedReason);
  const raw = section.content.trim();
  // An unmatched anchor leaves the whole page on the parent and its sections again on the children.
  if (HEADING_PATTERN.test(raw.split('\n')[0] ?? '') && target.sources.some((source) => source.includes(raw))) return;
  const renamed = claimImages(target, section, renameImage);
  target.sources.push(raw);
  target.parts.push(asSection(rewriteImagePaths(raw, renamed), section.title, level));
}

function toMergedNode(node: RawBookNode): MergedNode {
  return {
    images: new Map(node.embeddedImages.map((image) => [image.destination, image])),
    node,
    parts: [node.content.trim()],
    reasons: new Set(node.degradedReason ? [node.degradedReason] : []),
    sources: [node.content.trim()]
  };
}

/** Folds every node deeper than `depth` into its ancestor at that depth, keeping the reading order. */
export function collapseEpubNodes(input: {
  depth: number;
  nodes: readonly RawBookNode[];
  renameImage?: RenameImage;
}): RawBookNode[] {
  const renameImage = input.renameImage ?? ((image, destination) => ({ ...image, destination }));
  const paths = nodeLevels(input.nodes);
  const byKey = new Map(input.nodes.map((node) => [node.key, node]));
  const merged = new Map<string, MergedNode>();
  for (const node of input.nodes) {
    const path = paths.get(node.key) ?? [];
    const ancestor = path.length > input.depth ? byKey.get(path[input.depth - 1] ?? '') : undefined;
    if (!ancestor) continue;
    const target = merged.get(ancestor.key) ?? toMergedNode(ancestor);
    merged.set(ancestor.key, target);
    appendSection(target, node, Math.min(6, path.length - input.depth + 1), renameImage);
  }
  return input.nodes.filter((node) => (paths.get(node.key)?.length ?? 0) <= input.depth).map((node) => {
    const target = merged.get(node.key);
    if (!target) return node;
    return {
      content: target.parts.filter(Boolean).join('\n\n'),
      degradedReason: [...target.reasons].join('; ') || null,
      embeddedImages: [...target.images.values()],
      key: node.key,
      parentKey: node.parentKey,
      title: node.title
    };
  });
}

/** Characters a reader sees: Markdown marks, link targets, images and spacing are not counted. */
export function countReadableCharacters(markdown: string) {
  let text = '';
  let end = 0;
  for (const reference of collectMarkdownImageReferences(markdown)) {
    text += markdown.slice(end, reference.start);
    end = reference.end;
  }
  text += markdown.slice(end);
  const readable = text
    .replace(/\[\^[^\]]*\]:?/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/^\s{0,3}(```|~~~).*$/gm, '')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_`~|\\]/g, '')
    .replace(/\s+/g, '');
  return Array.from(readable).length;
}

/** Rows in topic-tree order: each node is followed by its children. */
export function describeEpubOutline(nodes: readonly RawBookNode[]): EpubOutlineRow[] {
  const children = new Map<string | null, RawBookNode[]>();
  for (const node of nodes) {
    const siblings = children.get(node.parentKey) ?? [];
    siblings.push(node);
    children.set(node.parentKey, siblings);
  }
  const rows: EpubOutlineRow[] = [];
  const visit = (parentKey: string | null, level: number) => {
    for (const node of children.get(parentKey) ?? []) {
      rows.push({ characters: countReadableCharacters(node.content), level, title: node.title });
      visit(node.key, level + 1);
    }
  };
  visit(null, 1);
  return rows;
}

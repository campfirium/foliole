import { buildAssetMarkdownUrl } from '../../platform/assetMarkdownUrl.js';
import type { NodeResourceReference } from '../database/nodeResourceReferences.js';
import { folioleMarkdownParser } from '../markdown/folioleMarkdownParser.js';

import { isCompleteImage } from './dataImageCompleteness.js';
import { collectBrokenImageText, isDataImageResidue } from './dataImageResidue.js';
import { collectImportDataImageNodes, collectUnusedDefinitionRemovals } from './importDataImageNodes.js';
import {
  applyTextReplacements, dataImageResourceReference, decodeDataImage, UNIMPORTABLE_IMAGE_PLACEHOLDER,
  type ImportDataImage, type TextReplacement
} from './importDataImages.js';

export interface StoredDataImageConversion {
  content: string;
  images: ImportDataImage[];
  /** Sorted, non-overlapping edits of the previous content, for carrying stored positions across. */
  replacements: TextReplacement[];
  resources: NodeResourceReference[];
}

// Older EPUB imports left the whole data image inside this visible hint.
const EPUB_HINT = /\[EPUB image not imported: ([^\n]*?) \((data:[^\s)]+)\)\]/gi;

function decodeCompleteImage(destination: string) {
  const image = decodeDataImage(destination);
  return image && isCompleteImage(image.bytes, image.mimeType) ? image : null;
}

function collectCodeSpans(content: string) {
  const spans: Array<{ from: number; to: number }> = [];
  folioleMarkdownParser.parse(content).iterate({
    enter(node) {
      if (node.name === 'FencedCode' || node.name === 'CodeBlock' || node.name === 'InlineCode') {
        spans.push({ from: node.from, to: node.to });
      }
    }
  });
  return spans;
}

function outsideCode<T extends TextReplacement>(content: string, replacements: T[]) {
  if (!replacements.length) return replacements;
  const code = collectCodeSpans(content);
  return replacements.filter(({ from, to }) => !code.some(span => from < span.to && to > span.from));
}

function epubHintReplacements(content: string, images: Map<string, ImportDataImage>, removeResidue: boolean) {
  const hints = [...content.matchAll(EPUB_HINT)].map(match => ({
    from: match.index, to: match.index + match[0].length, text: '', label: match[1]!, destination: match[2]!
  }));
  return outsideCode(content, hints).flatMap(({ from, to, label, destination }): TextReplacement[] => {
    const image = decodeCompleteImage(destination);
    if (!image) {
      return removeResidue && isDataImageResidue(destination) ? [{ from, to, text: UNIMPORTABLE_IMAGE_PLACEHOLDER }] : [];
    }
    images.set(image.storageKey, image);
    const alt = label.replace(/[\\[\]]/g, '\\$&');
    return [{ from, to, text: `![${alt}](${buildAssetMarkdownUrl(image.storageKey)})` }];
  });
}

function markdownImageReplacements(content: string, images: Map<string, ImportDataImage>, removeResidue: boolean) {
  const { nodes, definitions, linkedLabels } = collectImportDataImageNodes(content);
  const replacedLabels = new Set<string>();
  const keptLabels = new Set<string>();
  const replacements: TextReplacement[] = [];
  for (const node of nodes) {
    const image = decodeCompleteImage(node.destination);
    const residue = !image && removeResidue && isDataImageResidue(node.destination);
    if (node.referenceLabel !== undefined) (image || residue ? replacedLabels : keptLabels).add(node.referenceLabel);
    if (image) images.set(image.storageKey, image);
    else if (!residue) continue;
    replacements.push({ from: node.from, to: node.to,
      text: image ? node.render(buildAssetMarkdownUrl(image.storageKey)) : UNIMPORTABLE_IMAGE_PLACEHOLDER });
  }
  const unused = [...replacedLabels].filter(label => !linkedLabels.has(label) && !keptLabels.has(label));
  return [...replacements, ...collectUnusedDefinitionRemovals(content, definitions, unused)];
}

export interface StoredDataImageOptions {
  /** Set for material bodies that hold all their text; `breakpoints` mark where a part was removed. */
  residue?: { breakpoints: readonly number[] };
}

// Text left without an image around it; anything an image replacement already covers is not read twice.
function brokenTextReplacements(content: string, taken: TextReplacement[], breakpoints: readonly number[]) {
  return outsideCode(content, collectBrokenImageText(content, breakpoints))
    .filter(found => !taken.some(other => found.from < other.to && found.to > other.from));
}

/**
 * Turns the complete inline images of an already stored body into attachments. Unlike import, nothing
 * else changes: images that cannot be converted keep their exact text, except confirmed remains of a
 * cut image when `residue` is given.
 */
export function convertStoredDataImageContent(content: string,
  options: StoredDataImageOptions = {}): StoredDataImageConversion | null {
  const images = new Map<string, ImportDataImage>();
  const removeResidue = Boolean(options.residue);
  const found = [...markdownImageReplacements(content, images, removeResidue),
    ...epubHintReplacements(content, images, removeResidue)];
  if (options.residue) found.push(...brokenTextReplacements(content, found, options.residue.breakpoints));
  const replacements = found.sort((left, right) => left.from - right.from);
  if (!replacements.length) return null;
  return {
    content: applyTextReplacements(content, replacements),
    images: [...images.values()],
    replacements,
    resources: [...images.keys()].map(dataImageResourceReference)
  };
}

/** A position inside a replaced range moves to that range's start or end, so a span covers it whole. */
export function mapOffsetThroughReplacements(replacements: TextReplacement[], offset: number, side: 'left' | 'right') {
  let delta = 0;
  for (const { from, to, text } of replacements) {
    if (offset <= from) break;
    if (offset < to) return from + delta + (side === 'left' ? 0 : text.length);
    delta += text.length - (to - from);
  }
  return offset + delta;
}

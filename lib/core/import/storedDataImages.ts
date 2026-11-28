import { buildAssetMarkdownUrl } from '../../platform/assetMarkdownUrl.js';
import type { NodeResourceReference } from '../database/nodeResourceReferences.js';
import { folioleMarkdownParser } from '../markdown/folioleMarkdownParser.js';

import { isCompleteImage } from './dataImageCompleteness.js';
import { collectImportDataImageNodes, collectUnusedDefinitionRemovals } from './importDataImageNodes.js';
import {
  applyTextReplacements, dataImageResourceReference, decodeDataImage, type ImportDataImage, type TextReplacement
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

function epubHintReplacements(content: string, images: Map<string, ImportDataImage>) {
  const matches = [...content.matchAll(EPUB_HINT)];
  if (!matches.length) return [];
  const code = collectCodeSpans(content);
  return matches.flatMap((match): TextReplacement[] => {
    const from = match.index;
    const to = from + match[0].length;
    const image = code.some(span => from < span.to && to > span.from) ? null : decodeCompleteImage(match[2]!);
    if (!image) return [];
    images.set(image.storageKey, image);
    const alt = match[1]!.replace(/[\\[\]]/g, '\\$&');
    return [{ from, to, text: `![${alt}](${buildAssetMarkdownUrl(image.storageKey)})` }];
  });
}

function markdownImageReplacements(content: string, images: Map<string, ImportDataImage>) {
  const { nodes, definitions, linkedLabels } = collectImportDataImageNodes(content);
  const replacedLabels = new Set<string>();
  const keptLabels = new Set<string>();
  const replacements: TextReplacement[] = [];
  for (const node of nodes) {
    const image = decodeCompleteImage(node.destination);
    if (node.referenceLabel !== undefined) (image ? replacedLabels : keptLabels).add(node.referenceLabel);
    if (!image) continue;
    images.set(image.storageKey, image);
    replacements.push({ from: node.from, to: node.to, text: node.render(buildAssetMarkdownUrl(image.storageKey)) });
  }
  const unused = [...replacedLabels].filter(label => !linkedLabels.has(label) && !keptLabels.has(label));
  return [...replacements, ...collectUnusedDefinitionRemovals(content, definitions, unused)];
}

/**
 * Turns the complete inline images of an already stored body into attachments. Unlike import, nothing
 * else changes: images that cannot be converted keep their exact text.
 */
export function convertStoredDataImageContent(content: string): StoredDataImageConversion | null {
  const images = new Map<string, ImportDataImage>();
  const replacements = [...markdownImageReplacements(content, images), ...epubHintReplacements(content, images)]
    .sort((left, right) => left.from - right.from);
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

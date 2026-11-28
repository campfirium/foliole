import { buildAssetMarkdownUrl } from '../../platform/assetMarkdownUrl.js';
import { normalizeSafeMarkdownDataImageUrl, parseMarkdownDataImageSize } from '../../platform/markdownImageDataUrl.js';
import { folioleMarkdownParser } from '../markdown/folioleMarkdownParser.js';

import { collectImportDataImageNodes, collectUnusedDefinitionRemovals } from './importDataImageNodes.js';
import { isUnmanagedImportImage } from './importImagePolicy.js';
import { rewriteInlineImageReferences, type InlineImageReference } from './inlineImageReferences.js';
import { collectMarkdownImageReferences, parseMarkdownImageTarget } from './markdownImageReferences.js';

type ImportedImageResult = { status: 'skipped' } | { status: 'error'; message: string }
  | { status: 'imported'; storageKey: string };

const SMALL_IMAGE_MAX_SIDE = 128;

function isSmallDataImageDestination(destination: string) {
  const size = parseMarkdownDataImageSize(destination);
  return Boolean(size && size.width <= SMALL_IMAGE_MAX_SIDE && size.height <= SMALL_IMAGE_MAX_SIDE);
}

export function compactConsecutiveSmallDataImages(content: string) {
  let compacted = '';
  let cursor = 0;
  let previousWasSmallDataImage = false;

  for (const reference of collectMarkdownImageReferences(content)) {
    const parsedTarget = parseMarkdownImageTarget(reference.rawTarget);
    const isSmallDataImage = Boolean(parsedTarget && isSmallDataImageDestination(parsedTarget.destination));
    const gap = content.slice(cursor, reference.start);
    compacted += previousWasSmallDataImage && isSmallDataImage && gap.trim().length === 0 ? ' ' : gap;
    compacted += reference.fullMatch;
    cursor = reference.end;
    previousWasSmallDataImage = isSmallDataImage;
  }

  return `${compacted}${content.slice(cursor)}`;
}

type ImportImage = (reference: InlineImageReference) => ImportedImageResult;

const CODE_NODE_NAMES = new Set(['CodeBlock', 'Comment', 'CommentBlock', 'FencedCode', 'InlineCode']);

/** Local files written as a reference or a bare `<img>`, which the inline scan below does not see. */
function rewriteReferenceAndHtmlImages(content: string, importImage: ImportImage, degradedMessages: string[]) {
  const { nodes, definitions, linkedLabels } = collectImportDataImageNodes(content,
    destination => !destination.startsWith('//') && isUnmanagedImportImage(destination, 'markdown'));
  const replacements: { from: number; to: number; text: string }[] = [];
  const replacedLabels = new Set<string>();
  for (const node of nodes) {
    const original = content.slice(node.from, node.to);
    // An inline `![](…)` is left to the inline scan.
    if (node.referenceLabel === undefined && !original.startsWith('<')) continue;
    const result = importImage({ altText: '', destination: node.destination, fullMatch: original,
      suffix: '', syntax: 'markdown' });
    if (result.status === 'error') degradedMessages.push(result.message);
    if (result.status !== 'imported') continue;
    if (node.referenceLabel !== undefined) replacedLabels.add(node.referenceLabel);
    replacements.push({ from: node.from, to: node.to, text: node.render(buildAssetMarkdownUrl(result.storageKey)) });
  }
  replacements.push(...collectUnusedDefinitionRemovals(content, definitions,
    [...replacedLabels].filter(label => !linkedLabels.has(label))));
  let next = '';
  let cursor = 0;
  for (const replacement of replacements.sort((left, right) => left.from - right.from)) {
    next += content.slice(cursor, replacement.from) + replacement.text;
    cursor = replacement.to;
  }
  return next + content.slice(cursor);
}

/** Keeps sample syntax in code and comments away from the text scan, then puts it back. */
function maskCode(content: string) {
  const spans: string[] = [];
  let masked = '';
  let cursor = 0;
  folioleMarkdownParser.parse(content).iterate({ enter(node) {
    if (!CODE_NODE_NAMES.has(node.name)) return undefined;
    masked += `${content.slice(cursor, node.from)}\uE000${spans.length}\uE000`;
    spans.push(content.slice(node.from, node.to));
    cursor = node.to;
    return false;
  } });
  const restore = (text: string) => text.replace(/\uE000(\d+)\uE000/g, (match, index) => spans[Number(index)] ?? match);
  return { masked: masked + content.slice(cursor), restore };
}

export function rewriteImportedImageReferences(content: string, importImage: ImportImage) {
  const degradedMessages: string[] = [];
  if (!content.includes('![') && !/<img\b/i.test(content)) return { content, degradedMessages };
  const { masked, restore } = maskCode(rewriteReferenceAndHtmlImages(content, importImage, degradedMessages));
  const rewritten = rewriteInlineImageReferences(masked, (reference) => {
    const normalizedDataImageUrl = normalizeSafeMarkdownDataImageUrl(reference.destination);
    if (normalizedDataImageUrl) {
      const suffix = reference.suffix ? ` ${reference.suffix}` : '';
      return `![${reference.altText}](${normalizedDataImageUrl}${suffix})`;
    }

    const importResult = importImage(reference);
    if (importResult.status === 'skipped') {
      return reference.fullMatch;
    }
    if (importResult.status === 'error') {
      degradedMessages.push(importResult.message);
      return reference.fullMatch;
    }

    const suffix = reference.suffix ? ` ${reference.suffix}` : '';
    return `![${reference.altText}](${buildAssetMarkdownUrl(importResult.storageKey)}${suffix})`;
  });
  return { content: restore(compactConsecutiveSmallDataImages(rewritten)), degradedMessages };
}

import { deriveMarkdownImageTextAnchorRegions } from '../anchors/markdownImageTextAnchor.js';
import type { TextAnchorLocator } from '../anchors/textAnchorLocator.js';
import type { TextReplacement } from '../import/importDataImages.js';
import { mapOffsetThroughReplacements } from '../import/storedDataImages.js';

interface AnchorRemapInput {
  imageRegions: string | null;
  nextContent: string;
  previousContent: string;
  replacements: TextReplacement[];
  value: string;
}

function isTextLocator(value: unknown): value is TextAnchorLocator {
  const locator = value as Partial<TextAnchorLocator> | null;
  return typeof locator?.from === 'number' && typeof locator.to === 'number' && typeof locator.originalText === 'string';
}

function remapLocator(locator: TextAnchorLocator, input: AnchorRemapInput): TextAnchorLocator {
  const from = mapOffsetThroughReplacements(input.replacements, locator.from, 'left');
  const to = Math.max(from, mapOffsetThroughReplacements(input.replacements, locator.to, 'right'));
  // An anchor that already disagreed with the body keeps its quoted text for later repair.
  const quoted = input.previousContent.slice(locator.from, locator.to) === locator.originalText;
  return { ...locator, from, to, originalText: quoted ? input.nextContent.slice(from, to) : locator.originalText };
}

function parseAnchor(value: string) {
  try { return JSON.parse(value) as { id?: unknown; kind?: unknown; locator?: unknown } | null; } catch { return null; }
}

/** Returns null when the stored anchor has no readable text position, or does not change. */
export function remapAnchorThroughDataImageReplacements(input: AnchorRemapInput) {
  const raw = parseAnchor(input.value);
  if (!raw) return null;
  const ranges = (raw.locator as { ranges?: unknown } | undefined)?.ranges;
  const locators: unknown[] = Array.isArray(ranges) ? ranges : [raw.locator];
  if (!locators.every(isTextLocator)) return null;
  const next = locators.map(locator => remapLocator(locator, input));
  raw.locator = Array.isArray(ranges) ? { ...(raw.locator as object), ranges: next } : next[0];
  let imageRegions = input.imageRegions;
  if (raw.kind !== 'image-excerpt' && typeof raw.id === 'string' && raw.id.trim()) {
    const derived = deriveMarkdownImageTextAnchorRegions({ anchorId: raw.id, content: input.nextContent, locators: next });
    imageRegions = derived ? JSON.stringify(derived) : null;
  }
  const value = JSON.stringify(raw);
  return value === JSON.stringify(JSON.parse(input.value)) && imageRegions === input.imageRegions
    ? null : { imageRegions, value };
}

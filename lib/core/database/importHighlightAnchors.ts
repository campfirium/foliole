import { createContextExcerptLocator, type ContextExcerptLocator } from '../import/contextExcerptLocator.js';
import type { PreparedImportHighlightRecord } from '../import/contract.js';
import { collectBoundaryFragments } from '../import/controlledContextText.js';
import { trimMatchedExcerpts } from '../import/controlledContextTrim.js';
import {
  findPreparedHighlightExcerptInLocator,
  prepareHighlightExcerptCandidate
} from '../import/highlightExcerptMatch.js';

import type { AnchorSourcePlace } from './anchorLinkImportMarkers.js';
import {
  classifyImportedBodyCandidate,
  findFirstAvailableImportedBodyOccurrence,
  findUniqueAvailableImportedBodyOccurrence
} from './importHighlightBodyMatching.js';

export interface AnchoredImportedHighlightRecord extends PreparedImportHighlightRecord {
  anchorId: string;
  from?: number;
  kind: 'highlight' | 'cloze';
  sourcePlace?: AnchorSourcePlace;
  /** Kept on the anchor of a highlight whose place was not found. */
  sourceText?: string;
  to?: number;
}

function isUntrimmedLocatorCandidate(candidate: string, locatorText: string, highlightText: string) {
  const normalizedCandidate = candidate.trim();
  const normalizedLocator = locatorText.trim();
  return normalizedCandidate === normalizedLocator && normalizedCandidate.length >= 120 && normalizedCandidate.length > highlightText.length * 3;
}

function stripEmptyLinks(value: string) {
  return value.replace(/\[]\([^)]+\)/g, '').trim();
}

function resolveFullLocatorCandidate(highlightText: string, locatorText: string) {
  if (!locatorText.includes('\n')) {
    return [];
  }
  const firstHighlightLine = stripEmptyLinks(highlightText.split('\n').find((line) => line.trim().length > 0) ?? '');
  const firstLocatorLine = locatorText.split('\n')[0] ?? '';
  if (!firstHighlightLine) {
    return [locatorText];
  }
  const firstLineOffset = firstLocatorLine.indexOf(firstHighlightLine);
  return [firstLineOffset > 0 ? locatorText.slice(firstLineOffset) : locatorText];
}

function collectNormalizedSourceCandidates(
  locator: ContextExcerptLocator,
  candidates: string[]
) {
  return candidates
    .map((candidate) => {
      const prepared = prepareHighlightExcerptCandidate({ text: candidate });
      return findPreparedHighlightExcerptInLocator(locator, prepared);
    })
    .filter((candidate): candidate is string => Boolean(candidate));
}

function* collectAnchorExcerptCandidates(locator: ContextExcerptLocator, highlight: PreparedImportHighlightRecord) {
  const highlightText = highlight.content.replace(/\n※ [\s\S]*$/u, '').trim();
  const candidates = new Set([highlightText, highlight.content.trim()].filter(Boolean));
  yield* candidates;
  const fullLocatorCandidates = highlight.locatorText ? resolveFullLocatorCandidate(highlightText, highlight.locatorText) : [];
  const locatorCandidates = highlight.locatorText
    ? [
        ...fullLocatorCandidates,
        ...trimMatchedExcerpts(highlight.locatorText ?? '', highlightText, collectBoundaryFragments(highlightText))
          .filter((candidate) => !isUntrimmedLocatorCandidate(candidate, highlight.locatorText ?? '', highlightText))
      ]
    : [];
  for (const candidate of locatorCandidates) {
    const trimmed = candidate.trim();
    if (!trimmed || candidates.has(trimmed)) continue;
    candidates.add(trimmed);
    yield trimmed;
  }
  yield* collectNormalizedSourceCandidates(locator, [...candidates]);
}

export function applyImportedHighlightAnchors(input: {
  ambiguityPolicy?: 'first' | 'unique';
  content: string;
  highlights: PreparedImportHighlightRecord[] | undefined;
}) {
  const content = input.content;
  if (!input.highlights?.length) {
    return { content, highlights: [] as AnchoredImportedHighlightRecord[] };
  }

  const occupiedRanges: Array<{ from: number; to: number }> = [];
  const locatedHighlights: AnchoredImportedHighlightRecord[] = [];
  const locator = createContextExcerptLocator(content);

  input.highlights.forEach((highlight) => {
    if (!highlight.content.trim()) {
      return;
    }
    const highlightText = highlight.content.replace(/\n※ [\s\S]*$/u, '').trim();
    const primaryMatch = input.ambiguityPolicy === 'first'
      ? undefined : classifyImportedBodyCandidate(content, highlightText);
    if (primaryMatch?.status === 'ambiguous') {
      return;
    }
    const findAvailableOccurrence = input.ambiguityPolicy === 'first'
      ? findFirstAvailableImportedBodyOccurrence
      : findUniqueAvailableImportedBodyOccurrence;
    let range: { from: number; to: number } | null = null;
    for (const excerpt of collectAnchorExcerptCandidates(locator, highlight)) {
      range = findAvailableOccurrence(content, excerpt, occupiedRanges, excerpt === highlightText ? primaryMatch : undefined);
      if (range) break;
    }
    if (!range) {
      return;
    }
    const anchorId = `imported-highlight-${crypto.randomUUID()}`;
    occupiedRanges.push(range);
    locatedHighlights.push({
      ...highlight,
      anchorId,
      ...range,
      kind: 'highlight',
      locatorText: content.slice(range.from, range.to)
    });
  });

  return {
    content,
    highlights: locatedHighlights.sort((left, right) => {
      const leftFrom = left.from ?? Number.MAX_SAFE_INTEGER;
      const rightFrom = right.from ?? Number.MAX_SAFE_INTEGER;
      if (leftFrom !== rightFrom) {
        return leftFrom - rightFrom;
      }
      const leftTo = left.to ?? Number.MAX_SAFE_INTEGER;
      const rightTo = right.to ?? Number.MAX_SAFE_INTEGER;
      return leftTo - rightTo;
    })
  };
}

import type { PreparedImportRecord } from '../import/contract.js';
import { findLeadingFrontmatter, splitNodeFrontmatterAndBody } from '../markdown/leadingFrontmatter.js';
import { mergeSourceFrontmatter } from '../markdown/moveLeadingYaml.js';

import { applyImportedHighlightAnchors } from './importHighlightAnchors.js';

function normalizeImportedHighlightContent(content: string) {
  return content.replace(/\r\n?/g, '\n').trim();
}

function toUnmatchedHighlightRecords(input: PreparedImportRecord, existingHighlightContentSet: Set<string>) {
  return (input.unmatchedHighlights ?? [])
    .filter((highlight) => {
      const normalized = normalizeImportedHighlightContent(highlight.content);
      return normalized.length > 0 && (Boolean(highlight.nodeId) || !existingHighlightContentSet.has(normalized));
    })
    .map((highlight) => ({ ...highlight, locatorText: null }));
}

function toUnanchoredMatchedHighlightRecords(
  highlights: NonNullable<PreparedImportRecord['matchedHighlights']>,
  anchoredContents: Set<string>,
  anchoredNodeIds: Set<string>,
  existingHighlightContentSet: Set<string>
) {
  return highlights
    .filter((highlight) => {
      if (highlight.nodeId && anchoredNodeIds.has(highlight.nodeId)) return false;
      const normalized = normalizeImportedHighlightContent(highlight.content);
      return normalized.length > 0 && (Boolean(highlight.nodeId) || (
        !anchoredContents.has(normalized) && !existingHighlightContentSet.has(normalized)
      ));
    })
    .map((highlight) => ({ ...highlight, locatorText: null }));
}

function extractTopFrontmatter(content: string) {
  const normalized = content.replace(/\r\n?/g, '\n');
  const block = findLeadingFrontmatter(normalized);
  return block
    ? { body: normalized.slice(block.bodyStart).replace(/^\n+/, ''), frontmatter: normalized.slice(0, block.bodyStart).trimEnd() }
    : null;
}

export function needsReadwiseFrontmatterRefresh(existingContent: string, preparedContent: string) {
  const preparedFrontmatter = extractTopFrontmatter(preparedContent);
  if (!preparedFrontmatter) {
    return false;
  }
  return extractTopFrontmatter(existingContent)?.frontmatter !== preparedFrontmatter.frontmatter;
}

export function resolveReadwiseHighlightUpdate(input: {
  existingAnchoredChildContents?: string[];
  existingChildContents: string[];
  existingContent: string;
  existingFrontmatter: string | null;
  prepared: PreparedImportRecord;
}) {
  const existingHighlightContentSet = new Set(
    input.existingChildContents.map((content) => normalizeImportedHighlightContent(content)).filter(Boolean)
  );
  const existingAnchoredHighlightContentSet = new Set(
    (input.existingAnchoredChildContents ?? input.existingChildContents)
      .map((content) => normalizeImportedHighlightContent(content))
      .filter(Boolean)
  );
  const newMatchedHighlights =
    input.prepared.matchedHighlights?.filter((highlight) => {
      const normalized = normalizeImportedHighlightContent(highlight.content);
      return normalized.length > 0 && (
        Boolean(highlight.nodeId) || !existingAnchoredHighlightContentSet.has(normalized)
      );
    }) ?? [];
  const preparedFrontmatter = input.prepared.frontmatter !== undefined
    ? input.prepared.frontmatter
    : splitNodeFrontmatterAndBody(input.prepared.content).frontmatter;
  const frontmatter = preparedFrontmatter
    ? mergeSourceFrontmatter(input.existingFrontmatter, preparedFrontmatter)
    : input.existingFrontmatter;
  const content = input.existingContent;
  const anchoredImport = applyImportedHighlightAnchors({
    content,
    highlights: newMatchedHighlights
  });
  const anchoredContents = new Set(
    anchoredImport.highlights.map((highlight) => normalizeImportedHighlightContent(highlight.content))
  );
  const anchoredNodeIds = new Set(
    anchoredImport.highlights.map((highlight) => highlight.nodeId).filter((id): id is string => Boolean(id))
  );

  return {
    content: anchoredImport.content,
    /** The YAML field to store when the source changes it; `undefined` keeps the stored field. */
    frontmatter: frontmatter && frontmatter !== input.existingFrontmatter ? frontmatter : undefined,
    highlights: [
      ...anchoredImport.highlights,
      ...toUnanchoredMatchedHighlightRecords(
        newMatchedHighlights,
        anchoredContents,
        anchoredNodeIds,
        existingHighlightContentSet
      ),
      ...toUnmatchedHighlightRecords(input.prepared, existingHighlightContentSet)
    ]
  };
}

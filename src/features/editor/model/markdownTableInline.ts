import type { MarkdownInlineToken } from './markdownInlineProjectionTypes';
import { projectMarkdownInlineSegments, projectMarkdownInlineText } from './markdownInlineTextProjection';
import type { MarkdownLinkReferenceMap } from './markdownLinkReferences';

export type MarkdownTableInlineToken = MarkdownInlineToken;

export function tokenizeMarkdownTableInlineText(
  text: string,
  references: MarkdownLinkReferenceMap = new Map()
): MarkdownTableInlineToken[] {
  return projectMarkdownInlineText(text, references);
}

export function segmentMarkdownTableInlineText(text: string, references: MarkdownLinkReferenceMap = new Map()) {
  return projectMarkdownInlineSegments(text, references);
}

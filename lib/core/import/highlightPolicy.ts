import { findLeadingFrontmatter } from '../markdown/leadingFrontmatter.js';

import type { ImportHighlightPolicy } from './contract.js';

const IMPORTED_HIGHLIGHT_PATTERN = /==(.+?)==/g;

export interface ImportedInlineHighlight {
  content: string;
  label: null;
}

export function applyImportHighlightPolicy(content: string, policy: ImportHighlightPolicy) {
  if (policy === 'reference_only') {
    return {
      content,
      highlights: [] satisfies ImportedInlineHighlight[]
    };
  }

  const highlights: ImportedInlineHighlight[] = [];
  // The leading YAML block is metadata and is stored as written.
  const bodyStart = findLeadingFrontmatter(content)?.bodyStart ?? 0;
  const nextBody = content.slice(bodyStart).replace(IMPORTED_HIGHLIGHT_PATTERN, (_match, highlightedText: string) => {
    const normalized = highlightedText.trim();
    if (!normalized) {
      return highlightedText;
    }
    highlights.push({ content: normalized, label: null });
    return normalized;
  });

  return {
    content: `${content.slice(0, bodyStart)}${nextBody}`,
    highlights
  };
}

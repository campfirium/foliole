import { describe, expect, it } from 'vitest';

import { applyImportHighlightPolicy } from './highlightPolicy.js';
import { normalizeImportedMarkdownHeadings } from './normalizeImportedHeadings.js';

const YAML = '---\n# keep this comment\nnote: "==not a highlight=="\n---\n';

describe('import keeps the leading YAML block as written', () => {
  it('does not treat YAML comments as headings', () => {
    expect(normalizeImportedMarkdownHeadings(`${YAML}\n# Body\n\ntext`)).toBe(`${YAML}\n# Body\n\ntext`);
    expect(normalizeImportedMarkdownHeadings(`${YAML}\n# One\n\n# Two`)).toBe(`${YAML}\n## One\n\n## Two`);
  });

  it('extracts highlights from the body only', () => {
    const result = applyImportHighlightPolicy(`${YAML}a ==mark== here`, 'adopt');
    expect(result.content).toBe(`${YAML}a mark here`);
    expect(result.highlights.map(highlight => highlight.content)).toEqual(['mark']);
  });
});

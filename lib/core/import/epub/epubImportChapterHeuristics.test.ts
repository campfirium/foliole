import { describe, expect, it } from 'vitest';

import { increaseMarkdownHeadingLevels } from './epubImportChapterHeuristics.js';

describe('increaseMarkdownHeadingLevels', () => {
  it('demotes headings by one level and keeps the deepest level at six', () => {
    expect(increaseMarkdownHeadingLevels('# One\n##### Five\n###### Six')).toBe('## One\n###### Five\n###### Six');
  });

  it('leaves fenced code and blockquotes untouched', () => {
    expect(increaseMarkdownHeadingLevels('```\n# code\n```\n> # quote')).toBe('```\n# code\n```\n> # quote');
  });
});

import { describe, expect, it } from 'vitest';

import { collectMarkdownLineClassRanges } from './markdownBlockProjection';

/** The numbers of the lines drawn as the space between paragraphs, counted from one. */
function gapLines(text: string) {
  return collectMarkdownLineClassRanges(text)
    .filter((range) => range.className === 'cm-line-paragraph-gap')
    .map((range) => text.slice(0, range.from).split('\n').length);
}

describe('blank lines between paragraphs', () => {
  it('draws the single blank line between blocks as space', () => {
    expect(gapLines('One\n\nTwo\n \nThree')).toEqual([2, 4]);
    expect(gapLines('# Title\n\nText\n\n- a\n\n- b\n\n> Quote\n\nEnd')).toEqual([2, 4, 6, 8, 10]);
  });

  it('keeps the blank lines left beyond that, and those that open or end the text', () => {
    expect(gapLines('One\n\n\n\n\nTwo')).toEqual([2, 5]);
    expect(gapLines('\n\nOne\n')).toEqual([]);
  });

  it('leaves blank lines inside code, formulas and frontmatter alone', () => {
    expect(gapLines('```\n\n```')).toEqual([]);
    expect(gapLines('```\na\n\nb\n```\n\nText')).toEqual([6]);
    expect(gapLines('$$\na\n\nb\n$$')).toEqual([]);
    expect(gapLines('---\na: 1\n\nb: 2\n---\nText')).toEqual([]);
  });
});

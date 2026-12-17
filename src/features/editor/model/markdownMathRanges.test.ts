import { describe, expect, it } from 'vitest';

import { collectMarkdownMathRanges } from './markdownMathRanges';

describe('collectMarkdownMathRanges', () => {
  it('collects inline dollar and paren formulas', () => {
    expect(collectMarkdownMathRanges('Energy is $E=mc^2$ and \\(a+b\\).')).toEqual([
      expect.objectContaining({ display: 'inline', source: '$E=mc^2$', tex: 'E=mc^2' }),
      expect.objectContaining({ display: 'inline', source: '\\(a+b\\)', tex: 'a+b' })
    ]);
  });

  it('does not treat escaped dollars or currency values as formulas', () => {
    expect(collectMarkdownMathRanges('Escaped \\$x$ text.')).toEqual([]);
    expect(collectMarkdownMathRanges('Cost is $10 and $20.')).toEqual([]);
    expect(collectMarkdownMathRanges('Between $10-$20 today.')).toEqual([]);
    expect(collectMarkdownMathRanges('It costs $5.')).toEqual([]);
  });

  it('collects inline formulas that start with a digit or follow a hyphen', () => {
    expect(collectMarkdownMathRanges('Is $2$ ok, $1=\\lambda_2(A)$ and degree-$2$ too.').map(({ display, tex }) => ({ display, tex }))).toEqual([
      { display: 'inline', tex: '2' },
      { display: 'inline', tex: '1=\\lambda_2(A)' },
      { display: 'inline', tex: '2' }
    ]);
  });

  it('keeps adjacent inline formulas apart and ignores empty double dollars', () => {
    expect(collectMarkdownMathRanges('Pair $a$$b$ here.').map(({ tex }) => tex)).toEqual(['a', 'b']);
    expect(collectMarkdownMathRanges('Empty $$$$ here.')).toEqual([]);
  });

  it('reads double dollars inside a sentence as one inline formula on that line only', () => {
    expect(collectMarkdownMathRanges('Text $$x^2$$ more.')).toEqual([
      expect.objectContaining({ display: 'inline', source: '$$x^2$$', tex: 'x^2' })
    ]);
    expect(collectMarkdownMathRanges('Text $$x\ny$$ more.')).toEqual([]);
  });

  it('collects single-line dollar and bracket display formulas', () => {
    expect(collectMarkdownMathRanges('Before\n\n$$x^2$$\n\nAfter')).toEqual([
      expect.objectContaining({ display: 'block', source: '$$x^2$$', tex: 'x^2' })
    ]);
    expect(collectMarkdownMathRanges('Before\n\\[\\frac{1}{2}\\]\nAfter')).toEqual([
      expect.objectContaining({ display: 'block', source: '\\[\\frac{1}{2}\\]', tex: '\\frac{1}{2}' })
    ]);
  });

  it('collects standalone dollar and bracket display formulas', () => {
    expect(collectMarkdownMathRanges('Before\n$$\na^2+b^2=c^2\n$$\nAfter')).toEqual([
      expect.objectContaining({ display: 'block', tex: 'a^2+b^2=c^2' })
    ]);
    expect(collectMarkdownMathRanges('\\[\n\\frac{1}{2}\n\\]')).toEqual([
      expect.objectContaining({ display: 'block', tex: '\\frac{1}{2}' })
    ]);
  });

  it('does not parse dollar fences inside fenced code', () => {
    expect(collectMarkdownMathRanges('```tex\n$$\nx\n$$\n```')).toEqual([]);
  });
});

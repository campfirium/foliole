import { describe, expect, it } from 'vitest';

import { collectMarkdownInlineRanges } from './markdownInlineProjection';
import { isSafeMarkdownLinkHref } from './markdownLinkSafety';

function linkedText(source: string) {
  return collectMarkdownInlineRanges(source).filter((range) => range.kind === 'autolink').map((range) => range.text);
}

describe('Foliole links in text', () => {
  it('links a pasted bare Foliole link and leaves the punctuation after it out', () => {
    expect(linkedText('see foliole://node/node-1.')).toEqual(['foliole://node/node-1']);
    expect(linkedText('看这个：foliole://node/node-1，很好')).toEqual(['foliole://node/node-1']);
  });

  it('leaves other text, code and written links alone', () => {
    expect(linkedText('foliole is a word, xfoliole://node/a, foliole://other/a')).toEqual([]);
    expect(linkedText('`foliole://node/node-1`')).toEqual([]);
    expect(linkedText('[title](foliole://node/node-1)')).toEqual([]);
  });

  it('allows only well-formed Foliole links to be clicked', () => {
    expect(isSafeMarkdownLinkHref('foliole://node/Node-1')).toBe(true);
    expect(isSafeMarkdownLinkHref('foliole://settings/reset')).toBe(false);
    expect(isSafeMarkdownLinkHref('file:///etc/passwd')).toBe(false);
  });
});

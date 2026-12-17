import { expect, it } from 'vitest';

import { arxivHtmlUrl, arxivPdfUrl, parseArxivLink } from './arxivLink.js';

it('reads the paper from every arXiv link form', () => {
  expect(parseArxivLink('https://arxiv.org/abs/2312.00752')).toEqual({ id: '2312.00752', version: null });
  expect(parseArxivLink('https://arxiv.org/pdf/2312.00752v2.pdf')).toEqual({ id: '2312.00752', version: 'v2' });
  expect(parseArxivLink('https://arxiv.org/html/2312.00752v2/')).toEqual({ id: '2312.00752', version: 'v2' });
  expect(parseArxivLink('http://export.arxiv.org/abs/hep-th/9901001v3')).toEqual({ id: 'hep-th/9901001', version: 'v3' });
  expect(parseArxivLink('https://www.arxiv.org/abs/math.GT/0309136')).toEqual({ id: 'math.GT/0309136', version: null });
});

it('leaves other links alone', () => {
  expect(parseArxivLink('https://arxiv.org/list/cs.LG/recent')).toBeNull();
  expect(parseArxivLink('https://notarxiv.org/abs/2312.00752')).toBeNull();
  expect(parseArxivLink('not a link')).toBeNull();
});

it('builds the web version and PDF addresses', () => {
  const paper = { id: '2312.00752', version: 'v2' };
  expect(arxivHtmlUrl(paper)).toBe('https://arxiv.org/html/2312.00752v2');
  expect(arxivPdfUrl({ id: 'hep-th/9901001', version: null })).toBe('https://arxiv.org/pdf/hep-th/9901001');
});

it('reads the paper behind an ar5iv link the same way', () => {
  expect(parseArxivLink('https://ar5iv.labs.arxiv.org/html/1706.03762')).toEqual({ id: '1706.03762', version: null });
  expect(parseArxivLink('https://ar5iv.org/abs/hep-th/9901001')).toEqual({ id: 'hep-th/9901001', version: null });
});

import { describe, expect, it } from 'vitest';

import { buildEpubBookLinkIndex } from './epubBookLinkIndex.js';
import { createEpubBookLinkRewriter } from './epubBookLinkRewrite.js';

// Pages as the spine builder keys them: a contents page, two units, the second cut at two anchors.
const sourced = [
  { href: 'OEBPS/text/toc.xhtml', key: '0-OEBPS/text/toc.xhtml' },
  { href: 'OEBPS/text/unit_01.xhtml', key: '1-OEBPS/text/unit_01.xhtml' },
  { href: 'OEBPS/text/unit_03.xhtml', key: '2-OEBPS/text/unit_03.xhtml' }
];
const rawNodes = [
  { key: '0-OEBPS/text/toc.xhtml', parentKey: null },
  { key: '1-OEBPS/text/unit_01.xhtml', parentKey: null },
  { key: '2-OEBPS/text/unit_03.xhtml', parentKey: null },
  { key: '2-OEBPS/text/unit_03.xhtml::S1', parentKey: '2-OEBPS/text/unit_03.xhtml' },
  { key: '2-OEBPS/text/unit_03.xhtml::S2', parentKey: '2-OEBPS/text/unit_03.xhtml' }
];
const index = buildEpubBookLinkIndex(sourced, rawNodes);
const idForKey = (key: string) => `id(${key.replace(/^\d-OEBPS\/text\//u, '')})`;

function rewriterFor(placedKeys: string[] = rawNodes.map((node) => node.key)) {
  return createEpubBookLinkRewriter({ idForKey, index, placedKeys, rawNodes });
}

const tocKey = '0-OEBPS/text/toc.xhtml';

describe('EPUB book link rewrite', () => {
  it('points a page link and an anchor link at the topics they became', () => {
    const rewrite = rewriterFor();

    expect(rewrite('- [1.1 Hello](unit_01.xhtml)\n- [3.2 Later](unit_03.xhtml#S2)', tocKey)).toBe(
      '- [[node-id:id(unit_01.xhtml)|1.1 Hello]]\n- [[node-id:id(unit_03.xhtml::S2)|3.2 Later]]'
    );
  });

  it('opens the page itself for an anchor that did not become its own topic', () => {
    expect(rewriterFor()('[Note](unit_01.xhtml#n4)', tocKey)).toBe('[[node-id:id(unit_01.xhtml)|Note]]');
  });

  it('opens the nearest written ancestor when the split folded the target into it', () => {
    const rewrite = rewriterFor([tocKey, '1-OEBPS/text/unit_01.xhtml', '2-OEBPS/text/unit_03.xhtml']);

    expect(rewrite('[3.2](unit_03.xhtml#S2)', tocKey)).toBe('[[node-id:id(unit_03.xhtml)|3.2]]');
  });

  it('keeps only the text when the link would open its own topic or a page that was folded into it', () => {
    const rewrite = rewriterFor(['2-OEBPS/text/unit_03.xhtml']);

    expect(rewrite('See [3.2](unit_03.xhtml#S2).', '2-OEBPS/text/unit_03.xhtml')).toBe('See 3.2.');
  });

  it('keeps only the text when everything was gathered into the book topic', () => {
    expect(rewriterFor([])('[1.1 Hello](unit_01.xhtml)', null)).toBe('1.1 Hello');
  });

  it('keeps only the text for pages outside the imported book and the book topic itself', () => {
    const withoutIds = createEpubBookLinkRewriter({ index, placedKeys: rawNodes.map((node) => node.key), rawNodes });

    expect(rewriterFor()('[Missing](appendix.xhtml)', tocKey)).toBe('Missing');
    expect(withoutIds('[1.1](unit_01.xhtml)', null)).toBe('1.1');
  });

  it('leaves web links, same-page anchors, footnotes, images and code alone', () => {
    const text = [
      '[Site](https://example.com/unit_01.xhtml)', '[Top](#top)', 'Word[^1]', '![Cover](images/c.png)',
      '```', '[1.1](unit_01.xhtml)', '```'
    ].join('\n');

    expect(rewriterFor()(text, tocKey)).toBe(text);
  });

  it('turns label characters an internal link cannot hold into spaces', () => {
    expect(rewriterFor()('[A | B [x]\\]](unit_01.xhtml)', tocKey)).toBe('[[node-id:id(unit_01.xhtml)|A B x]]');
  });

  it('keeps an image inside a link as it is and drops the dead target', () => {
    expect(rewriterFor()('[![Fig](images/f.png)](unit_01.xhtml)', tocKey)).toBe('![Fig](images/f.png)');
  });

  it('opens the first section of a page that was cut entirely at its anchors', () => {
    const cutRaw = rawNodes.filter((node) => node.key !== '2-OEBPS/text/unit_03.xhtml');
    const cut = createEpubBookLinkRewriter({
      idForKey, index: buildEpubBookLinkIndex(sourced, cutRaw), placedKeys: cutRaw.map((node) => node.key), rawNodes: cutRaw
    });

    expect(cut('[3](unit_03.xhtml)', tocKey)).toBe('[[node-id:id(unit_03.xhtml::S1)|3]]');
  });

  it('finds a page by its unique file name when the text does not know its own page', () => {
    expect(rewriterFor()('[1.1](../other/unit_01.xhtml)', 'unknown')).toBe('[[node-id:id(unit_01.xhtml)|1.1]]');
  });
});

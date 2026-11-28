import { expect, it } from 'vitest';

import type { RawBookNode } from './epubImportTree.js';
import { collapseEpubNodes, describeEpubOutline, epubTreeDepth } from './epubSplitDepth.js';

function node(key: string, parentKey: string | null, content: string, extra: Partial<RawBookNode> = {}): RawBookNode {
  return { content, degradedReason: null, embeddedImages: [], key, parentKey, title: key, ...extra };
}

function image(byte: number) {
  return { bytes: new Uint8Array([byte]), destination: 'images/a.png', mimeType: 'image/png', originalName: 'a.png' };
}

const book = [
  node('Part', null, ''),
  node('Chapter', 'Part', '# Chapter\n\nIntro text.\n\n## Aside\n\nAside text.'),
  node('Section', 'Chapter', 'Section text.'),
  node('Group', 'Part', ''),
  node('Leaf', 'Group', '# Leaf\n\n```\n# not a heading\n```'),
  node('Other', null, '# Other\n\nOther text.')
];

it('folds deeper nodes into the first level in reading order with demoted headings', () => {
  const result = collapseEpubNodes({ depth: 1, nodes: book });

  expect(result.map((item) => item.key)).toEqual(['Part', 'Other']);
  expect(result[0]?.content).toBe([
    '## Chapter\n\nIntro text.\n\n### Aside\n\nAside text.',
    '### Section\n\nSection text.',
    '## Group',
    '### Leaf\n\n```\n# not a heading\n```'
  ].join('\n\n'));
  expect(result[1]).toBe(book[5]);
  expect(book[1]?.content.startsWith('# Chapter')).toBe(true);
});

it('does not repeat a section whose text the parent already holds', () => {
  const nodes = [
    node('Part', null, '# Part\n\n## Same\n\nBody once.'),
    node('Same', 'Part', '## Same\n\nBody once.')
  ];

  expect(collapseEpubNodes({ depth: 1, nodes })[0]?.content).toBe('# Part\n\n## Same\n\nBody once.');
});

it('keeps two different images written with the same path apart', () => {
  const nodes = [
    node('Part', null, ''),
    node('One', 'Part', '![](images/a.png)', { embeddedImages: [image(1)], degradedReason: 'first' }),
    node('Two', 'Part', '![](images/a.png)', { embeddedImages: [image(2)], degradedReason: 'second' }),
    node('Three', 'Part', '![](images/a.png)', { embeddedImages: [image(1)] })
  ];

  const [merged] = collapseEpubNodes({ depth: 1, nodes });

  expect(merged?.embeddedImages.map((item) => [item.destination, item.bytes[0]]))
    .toEqual([['images/a.png', 1], ['merged-2/images/a.png', 2]]);
  expect(merged?.content).toContain('## Two\n\n![](merged-2/images/a.png)');
  expect(merged?.content).toContain('## Three\n\n![](images/a.png)');
  expect(merged?.degradedReason).toBe('first; second');
});

it('reports the tree depth and each article with the characters it will hold', () => {
  expect(epubTreeDepth(book)).toBe(3);
  expect(describeEpubOutline(book).map((row) => [row.level, row.title, row.characters > 0])).toEqual([
    [1, 'Part', false],
    [2, 'Chapter', true],
    [3, 'Section', true],
    [2, 'Group', false],
    [3, 'Leaf', true],
    [1, 'Other', true]
  ]);
  expect(describeEpubOutline([node('N', null, '# 标题\n\n**正文** [链接](http://x.test) ![图](a.png)')])[0]?.characters).toBe(6);
});

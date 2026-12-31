import { expect, it } from 'vitest';

import { canImportHighlightsIntoNode } from './appPaletteHighlightImportCommand';

const node = (kind: 'folder' | 'topic', parentNodeId: string | null) => ({ anchorLink: null, kind, parentNodeId });

it('offers the command for a source topic only', () => {
  const nodes = {
    book: node('topic', 'shelf'), chapter: node('topic', 'book'), loose: node('topic', null), shelf: node('folder', null)
  };
  expect(canImportHighlightsIntoNode(nodes, 'book')).toBe(true);
  expect(canImportHighlightsIntoNode(nodes, 'loose')).toBe(true);
  expect(canImportHighlightsIntoNode(nodes, 'chapter')).toBe(false);
  expect(canImportHighlightsIntoNode(nodes, 'shelf')).toBe(false);
  expect(canImportHighlightsIntoNode(nodes, null)).toBe(false);
});

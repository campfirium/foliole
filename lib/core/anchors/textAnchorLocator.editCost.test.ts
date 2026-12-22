import { expect, it, vi } from 'vitest';

const toLineFeed = vi.hoisted(() => vi.fn());

vi.mock('./anchorLineEndings.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./anchorLineEndings.js')>();
  toLineFeed.mockImplementation(actual.toLineFeed);
  return { ...actual, toLineFeed };
});

import { createTextAnchorLocatorRemapper } from './textAnchorLocator.js';

it('reads both whole texts once for all the anchors of one edit', () => {
  const lines = Array.from({ length: 50 }, (_, index) => `Sentence ${index} stays.`);
  const previous = lines.join('\r\n');
  const next = `New opening. ${lines.join('\n')}`;
  const remap = createTextAnchorLocatorRemapper(next, previous);

  for (const originalText of lines) {
    const from = previous.indexOf(originalText);
    const moved = remap({ from, to: from + originalText.length, originalText });
    expect(next.slice(moved.from, moved.to)).toBe(originalText);
  }

  // The converted text is the comparison's input, so one conversion means one whole-text comparison.
  expect(toLineFeed).toHaveBeenCalledTimes(1);
});

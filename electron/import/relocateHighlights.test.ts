// @vitest-environment node

import { beforeEach, expect, it, vi } from 'vitest';

const { queryAll } = vi.hoisted(() => ({ queryAll: vi.fn() }));

vi.mock('../database/connection.js', () => ({ openDatabaseConnection: () => ({ driver: { queryAll } }) }));

import { relocateHighlights } from './relocateHighlights.js';

const previousContent = 'The committee reviewed the budget in March, and the budget was approved without changes. Later notes follow.';
const nextUnrelated = 'A recipe for soup: simmer the onions, then add the budget of spices you prefer. Serve warm.';

function highlightRow(originalText: string, from: number) {
  const anchorLink = { id: 'a1', kind: 'highlight', locator: { from, originalText, to: from + originalText.length } };
  return { anchor_link: JSON.stringify(anchorLink), id: 'h1', image_regions: null };
}

function relocate(nextContent: string, text: string) {
  queryAll.mockReturnValue([highlightRow(text, previousContent.indexOf(text))]);
  return relocateHighlights({ nextContent, nodeId: 'n1', previousContent, updatedAt: '2026-12-28T00:00:00.000Z' });
}

beforeEach(() => queryAll.mockReset());

it('keeps a short highlight in place when its surroundings survive the update', () => {
  const next = previousContent.replace('March', 'April');
  const [update] = relocate(next, 'budget was approved');
  expect(update?.anchorLink).toMatchObject({ locator: { from: next.indexOf('budget was approved') } });
});

it('treats a short highlight as lost when only the same word survives in an unrelated sentence', () => {
  const [update] = relocate(nextUnrelated, 'budget');
  expect(update?.anchorLink).toEqual({ id: 'a1', kind: 'highlight' });
  expect(update?.imageRegions).toBeNull();
});

it('still finds a long distinctive passage that moved to a new paragraph', () => {
  const text = 'the budget was approved without changes';
  const next = `Intro paragraph that was added. Totally different lead-in: ${text}. Closing remarks.`;
  const [update] = relocate(next, text);
  expect(update?.anchorLink).toMatchObject({ locator: { from: next.indexOf(text) } });
});

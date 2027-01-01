import { expect, it } from 'vitest';

import { placeInBook, type PlacementRequest } from './bookPlacement.js';
import { indexBookText } from './bookTextIndex.js';

/** Sentences that share no words, so nothing is found by accident. */
const sentence = (seed: number) => Array.from({ length: 12 }, (_, word) => (
  Math.abs(Math.sin(seed * 97 + word * 13) * 1e9).toString(36).replace(/[^a-z]/gu, '').slice(0, 7))).join(' ');
const filler = (from: number) => Array.from({ length: 60 }, (_, index) => sentence(from + index)).join('\n\n');
const SAME = 'It was the same sentence again and nobody noticed.';
const CHAPTERS = [
  { content: `# One\n\n${filler(0)}\n\n${SAME}\n\n${filler(100)}`, nodeId: 'one' },
  { content: `# Two\n\n${filler(200)}\n\nThe ferryman kept **every** coin he was given that winter.\n\n${filler(300)}`, nodeId: 'two' },
  { content: `# Three\n\n${filler(400)}\n\n${SAME}\n\n${filler(500)}`, nodeId: 'three' }
];
const index = indexBookText(CHAPTERS);
const anchors: PlacementRequest[] = [
  { place: 10, text: sentence(5) }, { place: 160, text: sentence(155) }, { place: 210, text: sentence(205) },
  { place: 350, text: sentence(355) }, { place: 410, text: sentence(405) }, { place: 550, text: sentence(555) }
];
const place = (request: PlacementRequest, others = anchors) => (
  placeInBook(index, [...others, request], { known: [], scale: 'location' }).at(-1));
const textAt = (found: ReturnType<typeof place>) => (
  found ? CHAPTERS.find(({ nodeId }) => nodeId === found.nodeId)!.content.slice(found.from, found.to) : null);

it('tells apart two places with the same text by where the device says it was', () => {
  expect(place({ place: 85, text: SAME })).toMatchObject({ nodeId: 'one' });
  expect(place({ place: 480, text: SAME })).toMatchObject({ nodeId: 'three' });
  expect(textAt(place({ place: 480, text: SAME }))).toBe(SAME);
});

it('leaves a repeated text without a place when the device cannot settle it', () => {
  expect(place({ place: 300, text: SAME })).toBeNull();
  expect(place({ place: null, text: SAME })).toBeNull();
  expect(place({ place: 85, text: SAME }, anchors.slice(0, 2))).toBeNull();
});

it('finds slightly different words only around where they should be', () => {
  const changed = 'The ferryman kept each coin he was given that winter.';
  expect(textAt(place({ place: 280, text: changed }))).toBe('The ferryman kept **every** coin he was given that winter.');
  expect(place({ place: 480, text: changed })).toBeNull();
  expect(place({ place: 280, text: changed }, [])).toBeNull();
});

it('rejects a single highlight that contradicts the order of the others, and only that one', () => {
  const wrong = { place: 540, text: sentence(20) };
  const found = placeInBook(index, [...anchors, wrong], { known: [], scale: 'location' });
  expect(found.at(-1)).toBeNull();
  expect(found.slice(0, -1).every(Boolean)).toBe(true);
  expect(place(wrong, [])).toMatchObject({ nodeId: 'one' });
});

it('ignores spacing and line endings and returns offsets of the stored text', () => {
  const content = '# 标题\r\n\r\n第一段。\r\n\r\n他说：“走 吧。”\r\n然后离开了。';
  const [found] = placeInBook(indexBookText([{ content, nodeId: 'a' }]), [{ place: null, text: '“走吧。”然后' }], { known: [], scale: 'location' });
  expect(content.slice(found!.from, found!.to)).toBe('“走 吧。”\r\n然后');
});

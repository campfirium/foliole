import { expect, it } from 'vitest';

import { canRevealClozeInPlace, findRepeatedVisualRange, listQuestionImageKeys } from './inPlaceClozeReveal';

const hash = 'a'.repeat(64);
const otherHash = 'b'.repeat(64);
const image = `![Cover](asset://${hash}.png)`;
const region = { attachmentId: hash, height: 0.2, width: 0.3, x: 0.1, y: 0.2 };
const imageLink = { id: 'cloze-1', kind: 'cloze', locator: region };
const formulaLink = { id: 'cloze-2', kind: 'cloze', locator: {
  display: 'block', fallbackRect: { height: 0.2, width: 0.3, x: 0.1, y: 0.2 }, formulaSource: '$$\nE=mc^2\n$$',
  kind: 'formula-region', occurrenceKey: 'block:0:12:E=mc^2',
  selection: { algorithm: 'katex-dom-leaf-v1', fallbackRect: { height: 0.2, width: 0.3, x: 0.1, y: 0.2 },
    leaves: [{ path: [0], structureFingerprint: 'mord', textFingerprint: 'E' }] }
} };

const formula = '$$\nE=mc^2\n$$';

it('opens the question image as long as the question still shows it', () => {
  expect(canRevealClozeInPlace({ anchorLink: imageLink, content: image })).toBe(true);
  expect(canRevealClozeInPlace({ anchorLink: imageLink, content: `Intro\n\n${image}\n\nMore` })).toBe(true);
  expect(canRevealClozeInPlace({ anchorLink: imageLink, content: 'Where is this?' })).toBe(false);
  expect(canRevealClozeInPlace({ anchorLink: imageLink, content: `![Other](asset://${otherHash}.png)` })).toBe(false);
});

it('opens the question formula as long as the question still shows it', () => {
  expect(canRevealClozeInPlace({ anchorLink: formulaLink, content: `Energy\n\n${formula}` })).toBe(true);
  expect(canRevealClozeInPlace({ anchorLink: formulaLink, content: 'Energy' })).toBe(false);
});

it('never applies to text cards', () => {
  expect(canRevealClozeInPlace({ anchorLink: null, content: image })).toBe(false);
});

function leftOver(answer: string, visual: Parameters<typeof findRepeatedVisualRange>[1]) {
  const range = findRepeatedVisualRange(answer, visual);
  return range && { text: answer.slice(0, range.from) + answer.slice(range.to), missingBreaks: range.missingBreaks };
}

it.each([
  ['only the image', image, { text: '', missingBreaks: 2 }],
  ['one line break after it', `${image}\n`, { text: '', missingBreaks: 1 }],
  ['text after it', `${image}\n\nParis`, { text: 'Paris', missingBreaks: 0 }],
  ['text on both sides', `Paris\n\n${image}\n\nFrance`, { text: 'Paris\n\nFrance', missingBreaks: 0 }],
  ['the image within a line', `See ${image} here`, { text: 'See  here', missingBreaks: 0 }],
  ['a resized copy', `![Cover|300](asset://${hash}.png)\n\nParis`, { text: 'Paris', missingBreaks: 0 }],
  ['an extra image', `${image}\n\n![Other](asset://${otherHash}.png)`, { text: `![Other](asset://${otherHash}.png)`, missingBreaks: 0 }],
  ['text only', 'Paris', null]
])('leaves the repeated image out of an answer with %s', (_name, answer, expected) => {
  expect(leftOver(answer, { imageKeys: listQuestionImageKeys(image, hash) })).toEqual(expected);
});

it('leaves the repeated formula out of an answer', () => {
  const region = { ...formulaLink.locator, id: 'cloze-2' } as never;
  expect(leftOver(formula, { formula: region })).toEqual({ text: '', missingBreaks: 2 });
  expect(leftOver(`${formula}\n\nEnergy`, { formula: region })).toEqual({ text: 'Energy', missingBreaks: 0 });
});

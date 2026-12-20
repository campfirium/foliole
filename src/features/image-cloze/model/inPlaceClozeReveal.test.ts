import { expect, it } from 'vitest';

import { canRevealClozeInPlace } from './inPlaceClozeReveal';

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

it('opens an untouched image answer on the question image, also inside a longer question', () => {
  expect(canRevealClozeInPlace({ anchorLink: imageLink, content: image, reveal: image })).toBe(true);
  expect(canRevealClozeInPlace({ anchorLink: imageLink, content: `Intro\n\n${image}\n\nMore`, reveal: `${image}\n` })).toBe(true);
});

it.each([
  ['added text', `${image}\n\nParis`],
  ['text only', 'Paris'],
  ['another image', `![Other](asset://${otherHash}.png)`],
  ['an extra image', `${image}\n\n![Other](asset://${otherHash}.png)`],
  ['nothing', '']
])('keeps the answer pane when the answer has %s', (_name, reveal) => {
  expect(canRevealClozeInPlace({ anchorLink: imageLink, content: image, reveal })).toBe(false);
});

it('keeps the answer pane when the question no longer shows the image', () => {
  expect(canRevealClozeInPlace({ anchorLink: imageLink, content: 'Where is this?', reveal: image })).toBe(false);
});

it('opens an untouched formula answer in place and keeps an edited one in its pane', () => {
  const formula = '$$\nE=mc^2\n$$';
  expect(canRevealClozeInPlace({ anchorLink: formulaLink, content: formula, reveal: formula })).toBe(true);
  expect(canRevealClozeInPlace({ anchorLink: formulaLink, content: formula, reveal: `${formula}\n\nEnergy` })).toBe(false);
});

it('never applies to text cards', () => {
  expect(canRevealClozeInPlace({ anchorLink: null, content: image, reveal: image })).toBe(false);
});

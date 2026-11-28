import { expect, it } from 'vitest';

import { remapAnchorThroughDataImageReplacements } from '../database/storedDataImageAnchorRemap.js';

import { convertStoredDataImageContent } from './storedDataImages.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yZB8AAAAASUVORK5CYII=';
const GIF = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const PNG_URL = `data:image/png;base64,${PNG}`;
const GIF_URL = `data:image/gif;base64,${GIF}`;

function carry(previous: string, from: number, to: number) {
  const converted = convertStoredDataImageContent(previous)!;
  const value = JSON.stringify({ id: 'a', kind: 'highlight', locator: { from, to, originalText: previous.slice(from, to) } });
  const result = remapAnchorThroughDataImageReplacements({
    imageRegions: null, nextContent: converted.content, previousContent: previous,
    replacements: converted.replacements, value
  });
  const locator = JSON.parse(result?.value ?? value).locator as { from: number; to: number; originalText: string };
  expect(converted.content.slice(locator.from, locator.to)).toBe(locator.originalText);
  return { ...locator, content: converted.content, imageRegions: result?.imageRegions ?? null };
}

it('keeps anchors on their own text around reference, raw and inline images', () => {
  const previous = `intro\n\n![One][pic]\n\nsame words\n\n<img src="${GIF_URL}" alt="Two">\n\nsame words\n\n![Three](${PNG_URL}) end\n\n[pic]: ${PNG_URL}\n`;
  const before = carry(previous, 0, 5);
  expect(before.originalText).toBe('intro');
  for (const from of [previous.indexOf('same words'), previous.lastIndexOf('same words')]) {
    const anchor = carry(previous, from, from + 'same words'.length);
    expect(anchor.originalText).toBe('same words');
    const nth = previous.slice(0, from).includes('same words') ? 'lastIndexOf' : 'indexOf';
    expect(anchor.from).toBe(anchor.content[nth]('same words'));
  }
  const end = carry(previous, previous.indexOf(' end') + 1, previous.indexOf(' end') + 4);
  expect(end.originalText).toBe('end');
  expect(end.content).not.toContain('data:');
});

it('expands an anchor that starts inside an image to the whole image', () => {
  const previous = `a ![One](${PNG_URL}) tail`;
  const anchor = carry(previous, previous.indexOf('base64'), previous.length);
  expect(anchor.originalText).toMatch(/^!\[One\]\(asset:\/\/[a-f0-9]{64}\.png\) tail$/);
  expect(anchor.imageRegions).toContain('"attachmentId"');
});

it('restores an old EPUB hint line but not one shown as code', () => {
  const hint = `[EPUB image not imported: Map (${PNG_URL})]`;
  const converted = convertStoredDataImageContent(`${hint}\n\n\`${hint}\``)!;
  expect(converted.content).toMatch(/^!\[Map\]\(asset:\/\/[a-f0-9]{64}\.png\)\n\n`\[EPUB/);
  expect(converted.content.endsWith(`\`${hint}\``)).toBe(true);
});

it('leaves cut, unsupported and linked data exactly as written', () => {
  const content = [
    `![Cut](data:image/png;base64,${PNG.slice(0, 60)})`,
    `![Cut](data:image/gif;base64,${GIF.slice(0, 40)})`,
    '![Vector](data:image/svg+xml;base64,PHN2Zy8+)',
    `[download](${PNG_URL})`
  ].join('\n\n');
  expect(convertStoredDataImageContent(content)).toBeNull();
});

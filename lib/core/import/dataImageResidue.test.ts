import { describe, expect, it } from 'vitest';

import { UNIMPORTABLE_IMAGE_PLACEHOLDER as GONE } from './importDataImages.js';
import { convertStoredDataImageContent } from './storedDataImages.js';

const TINY = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yZB8AAAAASUVORK5CYII=', 'base64');

function png(bytes = 3000) {
  const chunk = Buffer.alloc(bytes + 12, 'a');
  chunk.writeUInt32BE(bytes, 0);
  chunk.write('tEXt', 4);
  return Buffer.concat([TINY.subarray(0, -12), chunk, TINY.subarray(-12)]).toString('base64');
}

const DATA = png();
const HEAD = DATA.slice(0, 2000);
const TAIL = DATA.slice(2000);

const clean = (content: string, breakpoints: number[] = []) =>
  convertStoredDataImageContent(content, { residue: { breakpoints } })?.content ?? content;

describe('remains of cut inline images', () => {
  it.each([
    ['a closed image whose middle was removed', `![a](data:image/png;base64,${HEAD}${DATA.slice(-400)})`],
    ['an image with edited, undecodable data', `![a](data:image/png;base64,${HEAD}!!${TAIL})`],
    ['a beginning with no end', `![a](data:image/png;base64,${HEAD}`],
    ['an unclosed HTML image', `<img alt="a" src="data:image/png;base64,${HEAD}`],
    ['an ending with no beginning', `${TAIL})`],
    ['an HTML ending with no beginning', `${TAIL}" alt="a">`],
    ['an old EPUB hint holding cut data', `[EPUB image not imported: a (data:image/png;base64,${HEAD})]`]
  ])('replaces %s', (_label, broken) => {
    expect(clean(`before\n\n${broken}\n\nafter`)).toBe(`before\n\n${GONE}\n\nafter`);
  });

  it('stops at the place where a part was removed', () => {
    const head = `before\n\n![a](data:image/png;base64,${HEAD}`;
    expect(clean(`${head}Chapter two`, [head.length])).toBe(`before\n\n${GONE}Chapter two`);
    expect(clean(`Chapter one${TAIL}) after`, ['Chapter one'.length])).toBe(`Chapter one${GONE} after`);
  });

  it('removes a reference definition left without its data', () => {
    expect(clean(`![a][one]\n\n[one]: data:image/png;base64,${HEAD}\n`)).toBe(`${GONE}\n\n`);
  });

  it.each([
    ['long text without images', `${'word '.repeat(300_000)}${'a'.repeat(5000)})`],
    ['other data addresses', `[file](data:text/plain;base64,${HEAD}) data:application/pdf;base64,${HEAD}`],
    ['a short hand-written sample', 'Write ![x](data:image/png;base64,iVBORw0KGgo... to embed.'],
    ['an unknown signature', `![a](data:image/png;base64,${'QUJD'.repeat(200)})`],
    ['a large SVG cut across parts', `![a](data:image/svg+xml;base64,${Buffer.from(`<svg>${' '.repeat(3000)}`).toString('base64')}`],
    ['code', `\`\`\`\n![a](data:image/png;base64,${HEAD}\n${TAIL})\n\`\`\`\n\n\`![a](data:image/png;base64,${HEAD}\``],
    ['a quoted part of the data without an ending', `> ${DATA.slice(100, 1900)})`],
    ['a long address', `[a](https://example.test/${'path/'.repeat(400)})`],
    ['a long HTML attribute', `<div data-blob="${'QUJD'.repeat(400)}">text</div>`]
  ])('keeps %s', (_label, content) => {
    expect(clean(content)).toBe(content);
  });

  it('keeps complete images that are only linked or held in HTML attributes', () => {
    const content = `[download](data:image/png;base64,${DATA}) <a href="data:image/png;base64,${DATA}">x</a>`;
    expect(clean(content)).toBe(content);
  });

  it('changes nothing about remains unless cleanup is requested', () => {
    expect(convertStoredDataImageContent(`![a](data:image/png;base64,${HEAD}`)).toBeNull();
    expect(convertStoredDataImageContent(`${TAIL})`)).toBeNull();
  });
});

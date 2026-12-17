// @vitest-environment node
import { expect, it } from 'vitest';

import { createTestZip } from '../../../../electron/ipc/testZipBuilder';
import { hashTextBody } from '../../../../lib/core/database/textBodyHash';
import type { EpubSplitDepth } from '../../../../lib/core/import/epub/epubSplitDepth';
import { createEpubGeneratedNodeId } from '../../../../lib/core/import/epubGeneratedNodeIdentity';

import { prepareSelectedEpubImport } from './selectedEpubImport';

const page = (body: string) => `<html><head><title>Linked Book</title></head><body>${body}</body></html>`;
const files: Record<string, string> = {
  'text/contents.xhtml': page('<h1>Contents</h1><p><a href="unit_01.xhtml">1.1 Greetings</a></p>' +
    '<p><a href="unit_03.xhtml#S2">3.2 | Numbers</a></p><p><a href="https://example.com/">Site</a></p>'),
  'text/unit_01.xhtml': page('<h1>Unit 1</h1><p>Hello. See <a href="unit_03.xhtml#S2">numbers</a>.</p>'),
  'text/unit_03.xhtml': page('<h1>Unit 3</h1><p>Intro.</p><h2 id="S1">Letters</h2><p>A.</p><h2 id="S2">Numbers</h2><p>1.</p>')
};
const nav = '<ol><li><a href="text/contents.xhtml">Contents</a></li><li><a href="text/unit_01.xhtml">Unit 1</a></li>' +
  '<li><a href="text/unit_03.xhtml">Unit 3</a><ol><li><a href="text/unit_03.xhtml#S1">Letters</a></li>' +
  '<li><a href="text/unit_03.xhtml#S2">Numbers</a></li></ol></li></ol>';

async function prepareBook(splitDepth?: EpubSplitDepth) {
  const names = Object.keys(files);
  const items = names.map((name, index) => `<item id="i${index}" href="${name}" media-type="application/xhtml+xml"/>`).join('');
  const opf = `<package version="3.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Linked Book</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${items}</manifest><spine>${names.map((_, index) => `<itemref idref="i${index}"/>`).join('')}</spine></package>`;
  const zip = createTestZip([
    { name: 'mimetype', content: 'application/epub+zip' },
    { name: 'META-INF/container.xml', content: '<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>' },
    { name: 'book.opf', content: opf },
    { name: 'nav.xhtml', content: `<html><body><nav epub:type="toc">${nav}</nav></body></html>` },
    ...names.map((name) => ({ name, content: files[name] ?? '' }))
  ].map((entry) => ({ ...entry, compression: 'store' as const })));
  const choose = splitDepth === undefined ? undefined : async () => ({ mode: 'free' as const, splitDepth });
  const prepared = await prepareSelectedEpubImport(new Uint8Array(zip), 'linked.epub', undefined, choose);
  // The phone and the web demo write each chapter under this id.
  const idOf = (title: string) => {
    const chapter = prepared.epubBook.chapters.find((entry) => entry.title === title);
    return chapter ? createEpubGeneratedNodeId(hashTextBody(`${prepared.sourceFingerprint}\u001f${chapter.key}`)) : null;
  };
  const contentOf = (title: string) => prepared.epubBook.chapters.find((entry) => entry.title === title)?.content ?? '';
  return { contentOf, idOf, root: prepared.content };
}

it('points contents links at the chapters and sections they open', async () => {
  const { contentOf, idOf } = await prepareBook();

  expect(contentOf('Contents')).toContain(`[[node-id:${idOf('Unit 1')}|1.1 Greetings]]`);
  expect(contentOf('Contents')).toContain(`[[node-id:${idOf('Numbers')}|3.2 Numbers]]`);
  expect(contentOf('Contents')).toContain('[Site](https://example.com/)');
  expect(contentOf('Unit 1')).toContain(`See [[node-id:${idOf('Numbers')}|numbers]].`);
});

it('opens the chapter that took in a section when the split stops at chapters', async () => {
  const { contentOf, idOf } = await prepareBook(1);

  expect(idOf('Numbers')).toBeNull();
  expect(contentOf('Contents')).toContain(`[[node-id:${idOf('Unit 3')}|3.2 Numbers]]`);
});

it('keeps only the link text when the whole book is one topic', async () => {
  const { root } = await prepareBook(0);

  expect(root).toContain('1.1 Greetings');
  expect(root).not.toContain('unit_01.xhtml');
  expect(root).not.toContain('node-id:');
});

// @vitest-environment node
import { expect, it } from 'vitest';

import { createTestZip } from '../../../../electron/ipc/testZipBuilder';

import { prepareSelectedTextImport } from './selectedImportFile';

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

function epubBytes() {
  const opf = '<package version="3.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Ranged</dc:title></metadata><manifest>'
    + '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'
    + '<item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/>'
    + '<item id="png" href="a.png" media-type="image/png"/></manifest><spine><itemref idref="c1"/></spine></package>';
  return new Uint8Array(createTestZip([
    { name: 'mimetype', content: 'application/epub+zip' },
    { name: 'META-INF/container.xml', content: '<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>' },
    { name: 'book.opf', content: opf },
    { name: 'nav.xhtml', content: '<html><body><nav epub:type="toc"><ol><li><a href="c1.xhtml">One</a></li></ol></nav></body></html>' },
    { name: 'c1.xhtml', content: '<html><head><title>One</title></head><body><h1>One</h1><p>Body <img src="a.png"/></p></body></html>' },
    { name: 'a.png', content: png },
    { name: 'filler.bin', content: new Uint8Array(512 * 1024).fill(7) }
  ].map(entry => ({ ...entry, compression: 'store' as const }))));
}

it('imports a selected EPUB through ranged reads without ever reading the whole file', async () => {
  const bytes = epubBytes();
  const reads: number[] = [];
  const file = {
    name: 'ranged.epub',
    size: bytes.length,
    arrayBuffer: async () => { throw new Error('whole-file read is forbidden'); },
    slice: (start?: number, end?: number) => {
      const part = bytes.slice(start, end);
      reads.push(part.length);
      return { arrayBuffer: async () => part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength) } as Blob;
    }
  };

  const whole = await prepareSelectedTextImport({ name: 'whole.epub', arrayBuffer: async () => bytes.buffer.slice(0) as ArrayBuffer });
  const ranged = await prepareSelectedTextImport(file);

  expect(ranged.epubBook?.chapters.map(chapter => chapter.title)).toEqual(whole.epubBook?.chapters.map(chapter => chapter.title));
  expect(ranged.epubBook?.files.map(entry => entry.storageKey)).toEqual(whole.epubBook?.files.map(entry => entry.storageKey));
  expect(reads.length).toBeGreaterThan(1);
  expect(Math.max(...reads)).toBeLessThan(bytes.length);
});

// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { PDFDocument } from 'pdf-lib';
import { expect, it, vi } from 'vitest';

import { extractPdfPageTextFromFile, toPdfDocumentData } from './pdfPageTextExtraction.js';

it('normalizes Buffer bytes to Uint8Array for pdfjs loading', () => {
  const buffer = Buffer.from([1, 2, 3, 4]);
  const normalized = toPdfDocumentData(buffer);

  expect(normalized).toBeInstanceOf(Uint8Array);
  expect(Buffer.isBuffer(normalized)).toBe(false);
  expect(Array.from(normalized)).toEqual([1, 2, 3, 4]);
});

it('reads a large PDF file by range, taking only what the page text needs', async () => {
  const document = await PDFDocument.load(await fs.readFile('tests/desktop/fixtures/pdf-user-journey.pdf'));
  // An unreferenced 12 MB stream: text extraction has no reason to read it.
  document.context.register(document.context.stream(new Uint8Array(12 * 1024 * 1024)));
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-pdf-range-'));
  const filePath = path.join(directory, 'large.pdf');
  try {
    await fs.writeFile(filePath, await document.save({ useObjectStreams: false }));
    const open = vi.spyOn(fs, 'open');
    const readFile = vi.spyOn(fs, 'readFile');
    const pages = await extractPdfPageTextFromFile(filePath);
    expect(pages.map(page => page.text)).toEqual([1, 2, 3].map(page =>
      `Foliole PDF User Journey Page ${page} ${['alpha', 'beta', 'gamma'][page - 1]} keyword`));
    expect(open).toHaveBeenCalledWith(filePath, 'r');
    expect(readFile).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
    await fs.rm(directory, { force: true, recursive: true });
  }
});

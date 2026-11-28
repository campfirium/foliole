import fs from 'node:fs/promises';

import { createTestZip } from '../../electron/ipc/testZipBuilder';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

function page(body: string) {
  return `<html><body>${body}</body></html>`;
}

function nestedBook(filler = '') {
  const chapters = ['Chapter 1', 'Chapter 2'];
  const entries = [
    { name: 'mimetype', content: 'application/epub+zip' },
    {
      name: 'META-INF/container.xml',
      content: '<?xml version="1.0"?><container version="1.0"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'
    },
    {
      name: 'OPS/book.opf',
      content: '<?xml version="1.0"?><package version="3.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Split Book</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="part" href="part.xhtml" media-type="application/xhtml+xml"/><item id="c0" href="c0.xhtml" media-type="application/xhtml+xml"/><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="part"/><itemref idref="c0"/><itemref idref="c1"/></spine></package>'
    },
    {
      name: 'OPS/nav.xhtml',
      content: page(`<nav epub:type="toc"><ol><li><a href="part.xhtml">Part One</a><ol>${chapters.map((title, index) => `<li><a href="c${index}.xhtml">${title}</a></li>`).join('')}</ol></li></ol></nav>`)
    },
    { name: 'OPS/part.xhtml', content: page('<h1>Part One</h1><p>Part intro.</p>') },
    ...chapters.map((title, index) => ({ name: `OPS/c${index}.xhtml`, content: page(`<h1>${title}</h1><p>Body of ${title}.</p><p>${filler}</p>`) }))
  ];
  return createTestZip(entries.map((entry) => ({ ...entry, compression: 'store' as const })));
}

test('chooses the first contents level before the book is written', async ({ desktopApp, desktopWindow }, testInfo) => {
  const fixturePath = testInfo.outputPath('split.epub');
  await fs.writeFile(fixturePath, nestedBook());
  await desktopWindow.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  await desktopWindow.reload();
  await expectWorkspaceShell(desktopWindow);
  await desktopApp.evaluate(({ dialog }, selectedPath) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selectedPath] });
  }, fixturePath);
  const importButton = desktopWindow.getByRole('button', { name: 'Import', exact: true });
  const dialog = desktopWindow.getByRole('dialog', { name: /Import EPUB/ });
  const titles = () => desktopWindow.evaluate(() => (window.__folioleWorkspaceDebug?.listNodes() ?? [])
    .map((node) => node.title)
    .filter((title) => /^(Split Book|Part One|Chapter \d)$/.test(title))
    .sort());

  await importButton.click();
  await expect(dialog.getByRole('listitem')).toHaveCount(3);
  await dialog.getByRole('button', { name: 'Cancel import' }).click();
  await expect(dialog).toBeHidden();
  expect(await titles()).toEqual([]);

  await importButton.click();
  await dialog.getByRole('radio', { name: 'Whole book' }).click();
  await expect(dialog.getByRole('listitem')).toHaveCount(1);
  await dialog.getByRole('radio', { name: 'Level 1' }).click();
  await expect(dialog.getByRole('listitem')).toHaveCount(1);
  const screenshot = testInfo.outputPath('epub-split-dialog.png');
  await desktopWindow.screenshot({ path: screenshot });
  await testInfo.attach('epub-split-dialog', { path: screenshot });
  await dialog.getByRole('button', { name: /^Free reading/ }).click();
  await expect(dialog).toBeHidden();

  await expect.poll(titles).toEqual(['Part One', 'Split Book']);
  const partId = await desktopWindow.evaluate(() => window.__folioleWorkspaceDebug?.listNodes()
    .find((node) => node.title === 'Part One')?.id ?? '');
  expect(await desktopWindow.evaluate((nodeId) => window.__folioleWorkspaceDebug?.openNode(nodeId), partId)).toBe(true);
  const workspace = desktopWindow.getByRole('main', { name: /Foliole workspace/ });
  for (const text of ['Part intro.', 'Body of Chapter 1.', 'Body of Chapter 2.']) {
    await expect(workspace).toContainText(text);
  }
  const imported = testInfo.outputPath('epub-split-imported.png');
  await desktopWindow.screenshot({ path: imported });
  await testInfo.attach('epub-split-imported', { path: imported });
});

test('shows what is too long and asks again before importing it', async ({ desktopApp, desktopWindow }, testInfo) => {
  const fixturePath = testInfo.outputPath('long.epub');
  await fs.writeFile(fixturePath, nestedBook('word '.repeat(130_000)));
  await desktopWindow.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  await desktopWindow.reload();
  await expectWorkspaceShell(desktopWindow);
  await desktopApp.evaluate(({ dialog }, selectedPath) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selectedPath] });
  }, fixturePath);
  const dialog = desktopWindow.getByRole('dialog', { name: /Import EPUB/ });
  const capture = async (name: string) => {
    const file = testInfo.outputPath(`${name}.png`);
    await desktopWindow.screenshot({ path: file });
    await testInfo.attach(name, { path: file });
  };

  await desktopWindow.getByRole('button', { name: 'Import', exact: true }).click();
  await dialog.getByRole('radio', { name: 'Level 1' }).click();
  await expect(dialog.getByRole('status')).toContainText('Too long to split only at Level 1.');
  await expect(dialog.getByRole('listitem')).toHaveCount(3);
  await expect(dialog.getByRole('listitem').first()).toContainText('Split automatically');
  await capture('epub-split-too-long');
  await dialog.getByRole('button', { name: /^Free reading/ }).click();
  await expect(dialog.getByRole('button', { name: 'Import anyway' })).toBeVisible();
  await capture('epub-split-confirm');
  await dialog.getByRole('button', { name: 'Choose again' }).click();
  await dialog.getByRole('button', { name: 'Cancel import' }).click();
  await expect(dialog).toBeHidden();
});

// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { beforeEach, expect, it, vi } from 'vitest';

const { clipboard, readFileDropList } = vi.hoisted(() => ({
  readFileDropList: vi.fn((): string[] => []),
  clipboard: {
    availableFormats: vi.fn((): string[] => []),
    read: vi.fn((format?: string) => {
      void format;
      return '';
    }),
    readBuffer: vi.fn(() => Buffer.alloc(0)),
    readText: vi.fn(() => '')
  }
}));

vi.mock('../clipboardAccess.js', () => ({
  electronClipboardAccess: clipboard,
  readElectronClipboardTextType: vi.fn((type: string) => clipboard.read(type))
}));

vi.mock('../diagnostics/mainProcessDiagnostics.js', () => ({ appendMainProcessDiagnosticLog: vi.fn() }));
vi.mock('../windowsClipboardNative.js', () => ({ loadWindowsClipboardAdapter: () => ({ readFileDropList }) }));

import { collectClipboardFilePaths } from './clipboardFilePaths.js';

beforeEach(() => {
  vi.clearAllMocks();
  readFileDropList.mockReturnValue([]);
  clipboard.availableFormats.mockReturnValue([]);
  clipboard.read.mockReturnValue('');
  clipboard.readBuffer.mockReturnValue(Buffer.alloc(0));
  clipboard.readText.mockReturnValue('');
});

it('imports every file copied in Windows Explorer, including non-ASCII names', async () => {
  const copied = ['C:\\Users\\me\\Desktop\\paper.pdf', 'C:\\Users\\me\\Desktop\\渐进阅读报告.pdf'];
  readFileDropList.mockReturnValue(copied);
  clipboard.availableFormats.mockReturnValue(['FileNameW']);
  clipboard.readBuffer.mockReturnValue(Buffer.from(`${copied[0]}\u0000`, 'utf16le'));

  await expect(collectClipboardFilePaths({ platform: 'win32' })).resolves.toEqual(copied);
});

it('keeps paths from other clipboard formats when the Windows file list cannot be read', async () => {
  readFileDropList.mockImplementation(() => { throw new Error('clipboard busy'); });
  clipboard.availableFormats.mockReturnValue(['FileNameW']);
  clipboard.readBuffer.mockReturnValue(Buffer.from('C:\\paper.pdf\u0000', 'utf16le'));

  await expect(collectClipboardFilePaths({ platform: 'win32' })).resolves.toEqual(['C:\\paper.pdf']);
});

it('waits for another app to release the clipboard before reading the Windows file list', async () => {
  const copied = ["C:\\Docs\\draft'"];
  readFileDropList.mockReturnValue(copied).mockImplementationOnce(() => {
    throw Object.assign(new Error('clipboard busy'), { code: 'windows_clipboard_open_failed' });
  });

  await expect(collectClipboardFilePaths({ platform: 'win32' })).resolves.toEqual(copied);
});

it('ignores non-path clipboard text with malformed URI escapes', async () => {
  clipboard.readText.mockReturnValue('Large copied note with 100% pending content');

  await expect(collectClipboardFilePaths()).resolves.toEqual([]);
});

it('only decodes file URI text candidates during text path detection', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-clipboard-path-'));
  const filePath = path.join(tempDir, 'space name.txt');
  await fs.writeFile(filePath, 'body');
  clipboard.readText.mockReturnValue(`file://${filePath.replace('space name', 'space%20name')}`);

  await expect(collectClipboardFilePaths()).resolves.toEqual([filePath]);
  await fs.rm(tempDir, { force: true, recursive: true });
});

it('ignores malformed file URI text candidates', async () => {
  clipboard.readText.mockReturnValue('file:%20');

  await expect(collectClipboardFilePaths()).resolves.toEqual([]);
});

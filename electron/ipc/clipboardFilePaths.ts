import fs from 'node:fs';

import { electronClipboardAccess, readElectronClipboardTextType } from '../clipboardAccess.js';
import { appendMainProcessDiagnosticLog } from '../diagnostics/mainProcessDiagnostics.js';
import { loadWindowsClipboardAdapter } from '../windowsClipboardNative.js';

const WINDOWS_FILE_NAME_FORMAT = 'FileNameW';
const URI_LIST_FORMAT = 'text/uri-list';
const FILE_LIST_READ_ATTEMPTS = 10;
const FILE_LIST_RETRY_MS = 10;

interface ClipboardFilePathCollectorOptions {
  platform?: NodeJS.Platform;
}

function normalizeFilePath(value: string) {
  return stripPathBoundary(value);
}

function stripPathBoundary(value: string) {
  return value.trim().replace(/^["']|["']$/g, '');
}

function isPlainPathCandidate(value: string) {
  return /^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(stripPathBoundary(value));
}

function decodeFileUriPath(value: string) {
  const trimmed = stripPathBoundary(value);
  if (!/^file:\/\//i.test(trimmed)) {
    return null;
  }
  try {
    return decodeURIComponent(trimmed.replace(/^file:\/\//i, '')).replace(/^\/([A-Za-z]:[\\/])/, '$1');
  } catch {
    return null;
  }
}

function normalizeTextPathCandidate(value: string) {
  const fileUriPath = decodeFileUriPath(value);
  if (fileUriPath) {
    return fileUriPath;
  }
  return isPlainPathCandidate(value) ? normalizeFilePath(value) : null;
}

function parsePathList(value: string) {
  const quotedPaths = Array.from(value.matchAll(/"([^"]+)"/g), (match) => match[1] ?? '').filter(Boolean);
  const candidates = quotedPaths.length > 0 ? quotedPaths : value.replaceAll('\u0000', '\n').split(/\r?\n/);
  return candidates.map(normalizeFilePath).filter(Boolean);
}

function parseWindowsFileNameBuffer(buffer: Buffer) {
  return parsePathList(buffer.toString('utf16le'));
}

function parseUriList(value: string) {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && line.startsWith('file:'))
    .map(decodeFileUriPath)
    .filter((filePath): filePath is string => Boolean(filePath));
}

function parseTextFilePaths(value: string) {
  const paths = value
    .split(/\r?\n/)
    .map(normalizeTextPathCandidate)
    .filter((filePath): filePath is string => Boolean(filePath));
  if (paths.length === 0 || paths.some((candidate) => !fs.existsSync(candidate))) {
    return [];
  }
  return paths;
}

// Another app may hold the clipboard briefly right after a copy.
async function readWindowsFileDropList(platform: NodeJS.Platform) {
  if (platform !== 'win32') return [];
  for (let attempt = 1; ; attempt += 1) {
    try {
      return loadWindowsClipboardAdapter().readFileDropList();
    } catch (error) {
      const busy = (error as NodeJS.ErrnoException).code === 'windows_clipboard_open_failed';
      if (!busy || attempt >= FILE_LIST_READ_ATTEMPTS) {
        appendMainProcessDiagnosticLog('clipboard_file_list_read_failed', { error });
        return [];
      }
      await new Promise((resolve) => setTimeout(resolve, FILE_LIST_RETRY_MS));
    }
  }
}

export async function collectClipboardFilePaths(options: ClipboardFilePathCollectorOptions = {}) {
  const formats = await electronClipboardAccess.availableFormats();
  const fileNameFormat = formats.find((format) => format === WINDOWS_FILE_NAME_FORMAT || format.includes(WINDOWS_FILE_NAME_FORMAT));
  const legacyFileNameFormat = formats.find((format) => format === 'FileName' || format.includes('FileName'));
  const uriListFormat = formats.find((format) => format === URI_LIST_FORMAT || format.includes(URI_LIST_FORMAT));
  const filePaths = new Set<string>();
  if (fileNameFormat) {
    for (const filePath of parseWindowsFileNameBuffer(await electronClipboardAccess.readBuffer(fileNameFormat))) {
      filePaths.add(filePath);
    }
  }
  if (!fileNameFormat && legacyFileNameFormat) {
    const bytes = await electronClipboardAccess.readBuffer(legacyFileNameFormat);
    for (const filePath of parsePathList(bytes.toString('utf8'))) {
      filePaths.add(filePath);
    }
  }
  if (uriListFormat) {
    for (const filePath of parseUriList(await readElectronClipboardTextType(URI_LIST_FORMAT))) {
      filePaths.add(filePath);
    }
  }
  for (const filePath of parseTextFilePaths(await electronClipboardAccess.readText())) {
    filePaths.add(filePath);
  }
  for (const filePath of await readWindowsFileDropList(options.platform ?? process.platform)) {
    filePaths.add(filePath);
  }
  return Array.from(filePaths);
}

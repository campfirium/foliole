import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveExternalSearchFolder } from './externalSearchFolderOwnership.js';
import { loadExternalSearchFolders } from './externalSearchFolders.js';

/** Beyond this a bare file name cannot be proven unique at a bounded cost, so it is left missing. */
const FOLDER_INDEX_ENTRY_LIMIT = 20_000;

/** `label` names the image to the user when `sourcePath` is a temporary copy. */
export type LocalImageLocation = { status: 'found'; sourcePath: string; label?: string }
  | { status: 'ambiguous'; sourcePath: string } | { status: 'missing'; sourcePath: string }
  | { status: 'unresolvable' };
export type LocalImageLocator = (destination: string, syntax: 'markdown' | 'obsidian') => LocalImageLocation;

function isAbsoluteLocalPath(destination: string) {
  return path.isAbsolute(destination) || path.posix.isAbsolute(destination) || path.win32.isAbsolute(destination);
}

function decodeMarkdownPath(destination: string) {
  try {
    return decodeURIComponent(destination);
  } catch {
    return destination;
  }
}

/** The path as written comes first; looser readings only apply when it names no file. */
export function readPathSpellings(destination: string) {
  if (/^file:/i.test(destination)) {
    try { return [fileURLToPath(destination)]; } catch { return [destination]; }
  }
  const withoutQuery = destination.split('?')[0] ?? '';
  const written = [destination, withoutQuery].filter(Boolean).map(decodeMarkdownPath);
  return [...new Set([...written, ...written.map(spelling => spelling.replace(/\\/g, '/'))])];
}

function indexFolderFiles(rootPath: string) {
  const filesByName = new Map<string, string[]>();
  const pending = [rootPath];
  let entryCount = 0;
  for (let next = 0; next < pending.length; next += 1) {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(pending[next]!, { withFileTypes: true }); } catch { continue; }
    entryCount += entries.length;
    if (entryCount > FOLDER_INDEX_ENTRY_LIMIT) return new Map<string, string[]>();
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const entryPath = path.join(pending[next]!, entry.name);
      if (entry.isDirectory()) pending.push(entryPath);
      if (!entry.isFile()) continue;
      const name = entry.name.normalize('NFC');
      filesByName.set(name, [...filesByName.get(name) ?? [], entryPath]);
    }
  }
  return filesByName;
}

/** Locates the images of one imported document; its folder is listed at most once. */
export function createLocalImageLocator(sourceLocator: string): LocalImageLocator {
  const hasSource = Boolean(sourceLocator.trim());
  let folderIndex: Map<string, string[]> | null = null;

  return (destination, syntax) => {
    const spellings = readPathSpellings(destination);
    const attachmentRoot = resolveExternalSearchFolder(sourceLocator, loadExternalSearchFolders())
      ?.attachment_root_path?.trim();
    const roots = [hasSource ? path.dirname(sourceLocator) : null, attachmentRoot || null]
      .filter((root): root is string => root !== null);
    const candidates = spellings.flatMap(spelling => isAbsoluteLocalPath(spelling)
      ? [spelling] : roots.map(root => path.resolve(root, spelling)));
    const existing = candidates.find(candidate => fs.existsSync(candidate));
    if (existing) return { status: 'found', sourcePath: existing };
    const [sourcePath] = candidates;
    if (!sourcePath) return { status: 'unresolvable' };

    // An Obsidian embed may name a file anywhere under the note's folder.
    if (syntax === 'obsidian' && hasSource && !/[\\/]/.test(destination)) {
      folderIndex ??= indexFolderFiles(path.dirname(sourceLocator));
      const matches = folderIndex.get(destination.normalize('NFC')) ?? [];
      if (matches.length === 1) return { status: 'found', sourcePath: matches[0]! };
      if (matches.length > 1) return { status: 'ambiguous', sourcePath };
    }
    return { status: 'missing', sourcePath };
  };
}

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type { PersistedImportRecord } from '../../lib/core/import/contract.js';
import { rewriteImportedImageReferences } from '../../lib/core/import/importImageReferences.js';
import { readTextFileImportPayload } from '../../lib/core/import/textFilePayload.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { readPathSpellings, type LocalImageLocator } from '../database/importImageSourcePaths.js';
import { runPreparedImport } from '../database/importPipeline.js';

import { readEpubArchiveIndex, type EpubZipEntry } from './epubArchive.js';
import { extractEpubEntry } from './epubArchiveExtraction.js';
import { buildPreparedImportRecord, type LoadPreparedImportOptions } from './importPreparedRecord.js';

const MARKDOWN_ENTRY = /\.(?:md|markdown)$/i;

export function isZipImportPath(filePath: string) {
  return path.extname(filePath).toLowerCase() === '.zip';
}

/**
 * Archivers that do not flag UTF-8 write either UTF-8 (macOS) or the system code page (Chinese Windows).
 * Common GBK names such as 图片 are also valid UTF-8, as two-byte characters, so outside Unix those read as GBK.
 */
function decodeEntryName(bytes: Uint8Array, source: { madeOnUnix: boolean; utf8Flagged: boolean }) {
  if (source.utf8Flagged) return new TextDecoder().decode(bytes);
  try {
    const name = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (source.madeOnUnix || !/[\u0080-\u07ff]/.test(name)) return name;
  } catch {
    // Not UTF-8 at all.
  }
  return new TextDecoder('gbk').decode(bytes);
}

function isArchiverMetadata(name: string) {
  return name.startsWith('__MACOSX/') || path.posix.basename(name).startsWith('._');
}

function asZipError(error: unknown) {
  const message = error instanceof Error ? error.message : 'unreadable package';
  return new Error(`ZIP import failed: ${message.replace(/^(?:EPUB|ZIP) import failed: /, '')}`);
}

async function openPackage(zipPath: string, root: string) {
  const index = await readEpubArchiveIndex(zipPath, decodeEntryName);
  const entries = new Map<string, EpubZipEntry>();
  for (const [name, entry] of index) {
    if (!isArchiverMetadata(name)) entries.set(name.normalize('NFC'), entry);
  }
  const extracted = new Map<string, string>();
  return {
    entries,
    extracted,
    async extract(name: string) {
      const existing = extracted.get(name);
      if (existing) return existing;
      const outputPath = path.join(root, `entry-${extracted.size}`);
      await extractEpubEntry(zipPath, entries.get(name)!, outputPath);
      extracted.set(name, outputPath);
      return outputPath;
    }
  };
}

/** The entry an image destination names, relative to its note; nothing outside the package qualifies. */
function findImageEntry(entries: ReadonlyMap<string, unknown>, noteName: string, destination: string) {
  for (const spelling of readPathSpellings(destination)) {
    if (spelling.startsWith('/') || /^[a-z]:/i.test(spelling)) continue;
    const name = path.posix.join(path.posix.dirname(noteName), spelling).normalize('NFC');
    if (entries.has(name)) return name;
  }
  return null;
}

async function prepareNote(zip: Awaited<ReturnType<typeof openPackage>>, zipPath: string, noteName: string,
  options: Omit<LoadPreparedImportOptions, 'importedAt'>) {
  const bytes = await readFile(await zip.extract(noteName));
  const prepared = buildPreparedImportRecord(
    { filePath: `${zipPath}/${noteName}`, kind: 'markdown', sourceName: path.posix.basename(noteName) },
    { ...readTextFileImportPayload(bytes, 'markdown'), ...options, importedAt: new Date().toISOString() }
  );
  const destinations: string[] = [];
  rewriteImportedImageReferences(prepared.content, reference => {
    destinations.push(reference.destination);
    return { status: 'skipped' };
  });
  for (const destination of destinations) {
    const entryName = findImageEntry(zip.entries, noteName, destination);
    if (entryName) await zip.extract(entryName);
  }
  const locate: LocalImageLocator = destination => {
    const entryName = findImageEntry(zip.entries, noteName, destination);
    const sourcePath = entryName ? zip.extracted.get(entryName) : undefined;
    return sourcePath ? { status: 'found', sourcePath, label: entryName! }
      : { status: 'missing', sourcePath: entryName ?? destination };
  };
  return { locate, prepared };
}

/**
 * Imports every Markdown file of a package as its own topic, taking images only from the package.
 * The package is read completely before writing, and all topics commit together or not at all.
 */
export async function runZipImport(zipPath: string,
  options: Omit<LoadPreparedImportOptions, 'importedAt'>): Promise<PersistedImportRecord[]> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'foliole-zip-import-'));
  try {
    const notes: Awaited<ReturnType<typeof prepareNote>>[] = [];
    try {
      const zip = await openPackage(zipPath, root);
      const noteNames = [...zip.entries.keys()].filter(name => MARKDOWN_ENTRY.test(name)).sort();
      if (noteNames.length === 0) throw new Error('the package has no Markdown file');
      for (const noteName of noteNames) notes.push(await prepareNote(zip, zipPath, noteName, options));
    } catch (error) {
      throw asZipError(error);
    }
    return await runWithDatabaseConnectionOwner(() => openDatabaseConnection().sqlite.transaction(
      () => notes.map(note => runPreparedImport(note.prepared, undefined, note.locate))
    ).immediate());
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

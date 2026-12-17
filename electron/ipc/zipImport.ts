import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type { PersistedImportRecord } from '../../lib/core/import/contract.js';
import { rewriteImportedImageReferences } from '../../lib/core/import/importImageReferences.js';
import { prepareTextFileImportPayload } from '../../lib/core/import/textFilePayload.js';
import {
  decodeZipEntryName, findZipImageEntry, isZipImportName, listZipImportEntries, listZipImportNotes, zipImportNoteKind
} from '../../lib/core/import/zipImportEntries.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import type { LocalImageLocator } from '../database/importImageSourcePaths.js';
import { runPreparedImport } from '../database/importPipeline.js';

import { readEpubArchiveIndex, type EpubZipEntry } from './epubArchive.js';
import { extractEpubEntry } from './epubArchiveExtraction.js';
import { buildPreparedImportRecord, type LoadPreparedImportOptions } from './importPreparedRecord.js';

export function isZipImportPath(filePath: string) {
  return isZipImportName(filePath);
}

function asZipError(error: unknown) {
  const message = error instanceof Error ? error.message : 'unreadable package';
  return new Error(`ZIP import failed: ${message.replace(/^(?:EPUB|ZIP) import failed: /, '')}`);
}

async function openPackage(zipPath: string, root: string) {
  const entries = listZipImportEntries<EpubZipEntry>(await readEpubArchiveIndex(zipPath, decodeZipEntryName));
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

async function prepareNote(zip: Awaited<ReturnType<typeof openPackage>>, zipPath: string, noteName: string,
  options: Omit<LoadPreparedImportOptions, 'importedAt'>) {
  const bytes = await readFile(await zip.extract(noteName));
  const kind = zipImportNoteKind(noteName);
  const prepared = buildPreparedImportRecord(
    { filePath: `${zipPath}/${noteName}`, kind, sourceName: path.posix.basename(noteName) },
    { ...(await prepareTextFileImportPayload(bytes, kind)), ...options, importedAt: new Date().toISOString() }
  );
  const destinations: string[] = [];
  rewriteImportedImageReferences(prepared.content, reference => {
    destinations.push(reference.destination);
    return { status: 'skipped' };
  });
  for (const destination of destinations) {
    const entryName = findZipImageEntry(zip.entries, noteName, destination);
    if (entryName) await zip.extract(entryName);
  }
  const locate: LocalImageLocator = destination => {
    const entryName = findZipImageEntry(zip.entries, noteName, destination);
    const sourcePath = entryName ? zip.extracted.get(entryName) : undefined;
    return sourcePath ? { status: 'found', sourcePath, label: entryName! }
      : { status: 'missing', sourcePath: entryName ?? destination };
  };
  return { locate, prepared };
}

/**
 * Imports every Markdown or HTML file of a package as its own topic, taking images only from the package.
 * The package is read completely before writing, and all topics commit together or not at all.
 */
export async function runZipImport(zipPath: string,
  options: Omit<LoadPreparedImportOptions, 'importedAt'>): Promise<PersistedImportRecord[]> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'foliole-zip-import-'));
  try {
    const notes: Awaited<ReturnType<typeof prepareNote>>[] = [];
    try {
      const zip = await openPackage(zipPath, root);
      const noteNames = listZipImportNotes(zip.entries);
      if (noteNames.length === 0) throw new Error('the package has no Markdown or HTML file');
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

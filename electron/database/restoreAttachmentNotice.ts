import fs from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';

import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import type { NativeRestoreAttachmentNotice } from '../../lib/platform/nativeUtilityContract.js';

const IGNORED_FILE_NAMES = new Set(['desktop.ini', 'thumbs.db']);

/** The host that made the backup, read before restore rewrites the library to this computer's host. */
export function readBackupHostName(databasePath: string) {
  let sqlite: Database.Database | null = null;
  try {
    sqlite = new Database(databasePath, { readonly: true, fileMustExist: true });
    const value = (sqlite.prepare("SELECT value FROM settings WHERE key = 'host_name'").get() as
      { value?: unknown } | undefined)?.value;
    if (typeof value !== 'string') return null;
    let parsed: unknown = value;
    try { parsed = JSON.parse(value); } catch { /* stored unquoted */ }
    return typeof parsed === 'string' && parsed.trim() ? parsed.trim() : null;
  } catch {
    return null;
  } finally {
    sqlite?.close();
  }
}

/**
 * Two cheap signals instead of checking every attachment: a backup made on another computer, or an Attachments
 * folder with no files. Either only matters when the restored library uses attachment files at all; a single
 * missing file is left to the PDF reader's own notice.
 */
export async function decideRestoreAttachmentNotice(args: {
  driver: DatabaseDriver; backupHostName: string | null; currentHostName: string; assetsDir: string | null;
}): Promise<NativeRestoreAttachmentNotice | null> {
  const usesAttachments = args.driver.queryOne<{ found: number }>(
    "SELECT 1 AS found FROM nodes WHERE resource_references <> '[]' LIMIT 1"
  );
  if (!usesAttachments) return null;
  if (args.backupHostName && args.backupHostName !== args.currentHostName) return 'other_computer';
  if (!args.assetsDir) return null;
  return await folderHasAnyFile(args.assetsDir) ? null : 'empty_folder';
}

/** Stops at the first file, so a full folder costs one directory read. */
async function folderHasAnyFile(directory: string): Promise<boolean> {
  let entries: fs.Dirent[];
  try { entries = await fs.promises.readdir(directory, { withFileTypes: true }); } catch { return false; }
  const folders: string[] = [];
  for (const entry of entries) {
    if (entry.isFile()) {
      if (!entry.name.startsWith('.') && !IGNORED_FILE_NAMES.has(entry.name.toLowerCase())) return true;
    } else if (entry.isDirectory()) folders.push(path.join(directory, entry.name));
  }
  for (const folder of folders) if (await folderHasAnyFile(folder)) return true;
  return false;
}

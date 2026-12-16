import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { resolveAppPaths } from '../ipc/paths.js';

export interface PdfCompressOriginalRecord {
  originalName: string;
  originalPath: string;
  originalStorageKey: string;
}

type OriginalRecordMap = Record<string, PdfCompressOriginalRecord>;

function storePath(databasePath: string) {
  const hash = createHash('sha256').update(databasePath).digest('hex');
  return path.join(resolveAppPaths().app_data_dir, 'pdf-compress-originals', `${hash}.json`);
}

function readAll(databasePath: string): OriginalRecordMap {
  const file = storePath(databasePath);
  if (!fs.existsSync(file)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as OriginalRecordMap : {};
  } catch {
    return {};
  }
}

function writeAll(databasePath: string, records: OriginalRecordMap) {
  const file = storePath(databasePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.partial`, JSON.stringify(records));
  fs.renameSync(`${file}.partial`, file);
}

/** Every topic's record at once, for callers that look at many topics. */
export function readPdfCompressOriginalRecords(databasePath: string): Readonly<OriginalRecordMap> {
  return readAll(databasePath);
}

export function readPdfCompressOriginalRecord(databasePath: string, nodeId: string): PdfCompressOriginalRecord | null {
  const entry = readAll(databasePath)[nodeId];
  if (!entry || typeof entry.originalStorageKey !== 'string' || typeof entry.originalPath !== 'string') return null;
  return entry;
}

/** Keeps the earliest pre-compression original if a topic is compressed more than once. */
export function recordPdfCompressOriginalIfAbsent(
  databasePath: string,
  nodeId: string,
  record: PdfCompressOriginalRecord
) {
  const all = readAll(databasePath);
  if (all[nodeId]) return all[nodeId]!;
  all[nodeId] = record;
  writeAll(databasePath, all);
  return record;
}

export function clearPdfCompressOriginalRecord(databasePath: string, nodeId: string) {
  const all = readAll(databasePath);
  if (!(nodeId in all)) return;
  delete all[nodeId];
  writeAll(databasePath, all);
}

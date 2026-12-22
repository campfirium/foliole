import { parseNodeResourceReferences } from '../../lib/core/database/nodeResourceReferences.js';
import type { NativeUsedAttachment } from '../../lib/platform/nativeAttachmentListContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { resolveRuntimeDataPaths } from '../database/runtimeDataPaths.js';

import { inventoryAttachmentDirectory } from './attachmentTrashFiles.js';
import { readPdfCompressOriginalRecords } from './pdfCompressOriginalStore.js';

const OWNERS_SQL = `SELECT id, resource_references FROM nodes
  WHERE +deleted_at IS NULL AND resource_references <> '[]'`;

/** Each owner's ancestors up to the top level; special nodes (Home, Inbox, Trash) are not part of a path. */
const PATHS_SQL = `WITH RECURSIVE chain(start, id, parent_id, title, depth) AS (
  SELECT n.id, n.id, n.parent_id, n.title, 0 FROM nodes n WHERE n.id IN (SELECT value FROM json_each(?))
  UNION ALL SELECT c.start, p.id, p.parent_id, p.title, c.depth + 1
    FROM chain c JOIN nodes p ON p.id = c.parent_id WHERE c.depth < 64
) SELECT start, title FROM chain WHERE id NOT LIKE 'special-%' ORDER BY start, depth DESC`;

function kindOf(role: string, storageKey: string): NativeUsedAttachment['kind'] | null {
  if (role === 'image') return 'image';
  return role === 'reference' && storageKey.endsWith('.pdf') ? 'pdf' : null;
}

/** A name that is only the file's hash says nothing to the user. */
function knownName(name: string | null) {
  return name && !/^[0-9a-f]{64}(\.|$)/i.test(name) ? name : null;
}

/** Files saved without a name take the topic's title, which is what the user knows them by. */
function fallbackName(path: string[] | undefined, storageKey: string) {
  const title = path?.at(-1)?.trim();
  return title ? `${title}${storageKey.slice(storageKey.lastIndexOf('.'))}` : storageKey;
}

/**
 * PDFs and images that live topics use, one row per file with every topic that uses it. A file only topics in
 * Trash use is not listed, nor one whose file is not on this device.
 */
export async function listUsedAttachments(): Promise<NativeUsedAttachment[]> {
  const { assetsDir, owners, paths, records } = await runWithDatabaseConnectionOwner(() => {
    const { dbPath, sqlite } = openDatabaseConnection();
    const rows = sqlite.prepare(OWNERS_SQL).all() as { id: string; resource_references: string }[];
    const titles = new Map<string, string[]>();
    const chain = sqlite.prepare(PATHS_SQL).all(JSON.stringify(rows.map((row) => row.id))) as { start: string; title: string }[];
    for (const step of chain) titles.set(step.start, [...(titles.get(step.start) ?? []), step.title]);
    return { assetsDir: resolveRuntimeDataPaths().assetsDir, owners: rows, paths: titles,
      records: readPdfCompressOriginalRecords(dbPath) };
  });
  const sizes = new Map(inventoryAttachmentDirectory(assetsDir)
    .map((file) => [file.storageKey, file.sizeBytes]));
  const files = new Map<string, NativeUsedAttachment>();
  for (const owner of owners) {
    for (const reference of parseNodeResourceReferences(owner.resource_references)) {
      const kind = kindOf(reference.role, reference.storage_key);
      const size = sizes.get(reference.storage_key);
      if (!kind || size === undefined) continue;
      const file = files.get(reference.storage_key) ?? { storage_key: reference.storage_key, kind,
        name: knownName(reference.original_name) ?? fallbackName(paths.get(owner.id), reference.storage_key), size_bytes: size,
        already_compressed: false, topics: [] };
      const record = records[owner.id];
      if (kind === 'pdf' && record && record.originalStorageKey !== reference.storage_key) file.already_compressed = true;
      if (!file.topics.some((topic) => topic.node_id === owner.id)) {
        file.topics.push({ node_id: owner.id, path: paths.get(owner.id) ?? [] });
      }
      files.set(reference.storage_key, file);
    }
  }
  const joined = (path: string[]) => path.join(' / ');
  return [...files.values()]
    .map((file) => ({ ...file, topics: file.topics.sort((a, b) => joined(a.path).localeCompare(joined(b.path))) }))
    .sort((a, b) => b.size_bytes - a.size_bytes || a.name.localeCompare(b.name));
}

import {
  normalizeReadwiseRemoteSource,
  normalizeRemoteAnnotationBindings,
  READWISE_REMOTE_SOURCE_KEY
} from '../readwise/readwiseRemoteIdentity.js';
import { readwiseAnnotationNodeIdFor } from '../readwise/readwiseRemoteNodeIds.js';

import type { DbPort } from './dbPort.js';
import { SYNC_GROUP_MERGE_READWISE_DROPPED_KEYS } from './syncGroupMergeReadwise.js';

/** How the group names the Readwise content a joining library may also have imported. */
export interface ReadwiseRekeyTable {
  version: 1;
  connectionRef: string;
  sources: {
    documentId: string;
    sourceFingerprint: string;
    nodeId: string | null;
    /** Only bindings whose node identity does not follow from the connection. */
    annotations: { remoteId: string; nodeId: string }[];
    chapters: { nodeId: string; path: string }[];
  }[];
}

export async function loadReadwiseConnectionRef(db: DbPort) {
  const [row] = await db.query<{ value_json: string }>(`SELECT value_json FROM setting_records
    WHERE key = ? AND scope = 'user_space' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1`,
  [READWISE_REMOTE_SOURCE_KEY]);
  try {
    return normalizeReadwiseRemoteSource(JSON.parse(row?.value_json ?? 'null'))?.connectionRef ?? null;
  } catch {
    return null;
  }
}

/**
 * Book chapters carry no stored remote identity, so both libraries match them by their titles from the book
 * down; same-titled siblings are told apart by import order.
 */
export async function readReadwiseBookChapters(db: DbPort, rootId: string) {
  const rows = await db.query<{ id: string; parent_id: string; title: string }>(`WITH RECURSIVE book(id) AS (
      SELECT id FROM nodes WHERE id = ?
      UNION SELECT child.id FROM nodes child JOIN book ON child.parent_id = book.id
    ) SELECT n.id, n.parent_id, n.title FROM book JOIN nodes n ON n.id = book.id
    WHERE n.id LIKE 'node-epub-%' ORDER BY n.created_at, n.id`, [rootId]);
  const chapters: { nodeId: string; path: string }[] = [];
  const walk = (parentId: string, prefix: unknown[]) => {
    const seen = new Map<string, number>();
    for (const row of rows.filter((candidate) => candidate.parent_id === parentId)) {
      const ordinal = seen.get(row.title) ?? 0;
      seen.set(row.title, ordinal + 1);
      const path = [...prefix, [row.title, ordinal]];
      chapters.push({ nodeId: row.id, path: JSON.stringify(path) });
      walk(row.id, path);
    }
  };
  walk(rootId, []);
  return chapters;
}

export async function loadReadwiseRekeyTable(db: DbPort): Promise<ReadwiseRekeyTable | null> {
  const connectionRef = await loadReadwiseConnectionRef(db);
  if (!connectionRef) return null;
  const rows = await db.query<{
    latest_node_id: string | null; remote_annotations_json: string;
    remote_document_id: string; source_fingerprint: string;
  }>(`SELECT source_fingerprint, latest_node_id, remote_document_id, remote_annotations_json FROM import_sources
    WHERE remote_provider = 'readwise' AND remote_connection_ref = ? AND remote_document_id IS NOT NULL`,
  [connectionRef]);
  const sources: ReadwiseRekeyTable['sources'] = [];
  for (const row of rows) {
    sources.push({
      documentId: row.remote_document_id,
      sourceFingerprint: row.source_fingerprint,
      nodeId: row.latest_node_id,
      annotations: parseReadwiseBindings(row.remote_annotations_json)
        .filter((item) => item.nodeId !== readwiseAnnotationNodeIdFor(connectionRef, item.remoteId))
        .map(({ remoteId, nodeId }) => ({ remoteId, nodeId })),
      chapters: row.latest_node_id ? await readReadwiseBookChapters(db, row.latest_node_id) : []
    });
  }
  return { version: 1, connectionRef, sources };
}

export function parseReadwiseBindings(json: string) {
  try {
    return normalizeRemoteAnnotationBindings(JSON.parse(json));
  } catch {
    return [];
  }
}

/** Not a table: devices that only know tables read it as none. */
const UNCONFIGURED_NOTICE = JSON.stringify({ version: 1, unconfigured: true });

/**
 * What an approving device says about the group's Readwise: the table naming its content, that the group never
 * set it up, or nothing when there is a setup without API content.
 */
export async function loadReadwiseJoinNotice(db: DbPort) {
  const table = await loadReadwiseRekeyTable(db);
  if (table) return JSON.stringify(table);
  const keys = SYNC_GROUP_MERGE_READWISE_DROPPED_KEYS;
  const setup = await db.query(`SELECT 1 AS present FROM setting_records WHERE scope = 'user_space'
    AND deleted_at IS NULL AND key IN (${keys.map(() => '?').join(', ')}) LIMIT 1`, [...keys]);
  return setup.length ? null : UNCONFIGURED_NOTICE;
}

export function isReadwiseUnconfiguredNotice(json: string) {
  return json === UNCONFIGURED_NOTICE;
}

/** A table from an approving device that cannot be understood is simply absent. */
export function parseReadwiseRekeyTable(json: string): ReadwiseRekeyTable | null {
  try {
    const value = JSON.parse(json) as Partial<ReadwiseRekeyTable> | null;
    const valid = value?.version === 1 && typeof value.connectionRef === 'string' && value.connectionRef &&
      Array.isArray(value.sources) && value.sources.every((source) =>
        typeof source?.documentId === 'string' && typeof source.sourceFingerprint === 'string' &&
        (source.nodeId === null || typeof source.nodeId === 'string') &&
        Array.isArray(source.annotations) && Array.isArray(source.chapters));
    return valid ? value as ReadwiseRekeyTable : null;
  } catch {
    return null;
  }
}

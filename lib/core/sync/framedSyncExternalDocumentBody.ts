import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';

import type { NativeSyncObjectRecord } from '../../platform/nativeSyncContract.js';
import { resolveNodeOpeningText } from '../nodes/nodeOpeningPreview.js';
import { TEXT_BODY_MAX_BYTES } from '../nodes/textBodyBudget.js';

import type { DbPort } from './dbPort.js';
import type { CanonicalBlob, CanonicalFact } from './framedSyncCanonicalManifest.js';
import { validateSyncBodyBytes } from './syncBodyBytes.js';

/** Object types whose text body lives inline in their own row and travels as one role-5 blob. */
const INLINE_BODY_SOURCES = {
  external_document: { idKey: 'document_id', sql: 'SELECT content FROM external_documents WHERE document_id = ?' },
  feed_item: { idKey: 'id', sql: 'SELECT content FROM feed.feed_items WHERE id = ?' }
} as const;

export type InlineBodyObjectType = keyof typeof INLINE_BODY_SOURCES;

export function hasInlineTextBody(objectType: string): objectType is InlineBodyObjectType {
  return Object.hasOwn(INLINE_BODY_SOURCES, objectType);
}

export async function loadFramedExternalDocumentBody(db: DbPort, documentId: string, blob: CanonicalBlob,
  objectType: InlineBodyObjectType = 'external_document') {
  const [row] = await db.query<{ content: string }>(INLINE_BODY_SOURCES[objectType].sql, [documentId]);
  if (!row || blob.role !== 5 || !blob.required || blob.byteLength > BigInt(TEXT_BODY_MAX_BYTES)) {
    throw new Error('framed_sync_external_document_body_invalid');
  }
  return validateSyncBodyBytes(blob, new TextEncoder().encode(row.content));
}

export async function selectFramedExternalDocumentBody(db: DbPort, payload: string | null,
  objectType: InlineBodyObjectType = 'external_document'): Promise<CanonicalBlob[]> {
  const source = INLINE_BODY_SOURCES[objectType];
  const document = payload === null ? null : JSON.parse(payload) as Record<string, unknown>;
  if (!document || typeof document.body_blob_hash !== 'string') return [];
  const id = document[source.idKey];
  if (typeof id !== 'string') throw new Error('framed_sync_external_document_body_invalid');
  const [row] = await db.query<{ content: string }>(source.sql, [id]);
  if (!row) throw new Error('framed_sync_external_document_body_invalid');
  const data = new TextEncoder().encode(row.content);
  if (data.byteLength > TEXT_BODY_MAX_BYTES) throw new Error('request_sync_body_too_large');
  if (bytesToHex(sha256(data)) !== document.body_blob_hash) {
    throw new Error('framed_sync_external_document_body_invalid');
  }
  return [{ byteLength: BigInt(data.byteLength), required: true, role: 5, sha256: hexToBytes(document.body_blob_hash) }];
}

export function assertFramedExternalDocumentBody(fact: CanonicalFact, payload: string | null) {
  if (!fact.blobs.length) return;
  const hash = payload === null ? null : JSON.parse(payload).body_blob_hash as unknown;
  if (!hasInlineTextBody(fact.objectType) || fact.blobs.length !== 1 ||
      fact.blobs[0]!.role !== 5 || !fact.blobs[0]!.required ||
      bytesToHex(fact.blobs[0]!.sha256) !== hash) {
    throw new Error('framed_sync_external_document_body_invalid');
  }
}

/** Complete the existing external-document payload before its ordinary business writer runs. */
export function withFramedExternalDocumentBody<T extends NativeSyncObjectRecord>(record: T,
  bodies: readonly { hash: string; text: string }[]): T {
  if (!hasInlineTextBody(record.object_type) || record.deleted_at || !record.payload_json) return record;
  const payload = JSON.parse(record.payload_json) as { body_blob_hash?: unknown; title?: string };
  if (typeof payload.body_blob_hash !== 'string') return record;
  const body = bodies.find((entry) => entry.hash === payload.body_blob_hash);
  if (!body) throw new Error('framed_sync_external_document_body_invalid');
  const data = new TextEncoder().encode(body.text);
  if (data.byteLength > TEXT_BODY_MAX_BYTES || bytesToHex(sha256(data)) !== body.hash) {
    throw new Error('framed_sync_external_document_body_invalid');
  }
  if (record.object_type === 'feed_item') return { ...record, payload_json: JSON.stringify({ ...payload, content: body.text }) };
  return { ...record, payload_json: JSON.stringify({ ...payload, content: body.text,
    opening_text: resolveNodeOpeningText(body.text, payload.title ?? '') }) };
}

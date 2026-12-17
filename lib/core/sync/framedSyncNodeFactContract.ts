import { bytesToHex } from '@noble/hashes/utils.js';
import { z } from 'zod';

import type {
  CanonicalFact,
  CanonicalField,
  CanonicalValue
} from './framedSyncCanonicalManifest.js';
import { readFramedSyncNodeResources } from './framedSyncNodeResources.js';
import { readNodeRetention } from './framedSyncNodeRetentionValue.js';
import { textAlternativesSchema } from './topicTextState.js';

const textSelectionSchema = z.object({ version_id: z.string().min(1), created_at: z.string().datetime() });

export const FRAMED_SYNC_NODE_VERSION_FACT = Object.freeze({
  bodyFields: [
    'content_hash', 'host_name', 'is_tombstone',
    'parent_version_id', 'parent_version_ids', 'snapshot', 'updated_at',
    'version_created_at'
  ],
  bodyTextTransport: 'required BLOB_ROLE_NODE_BODY unless body_retired declares identity-only history',
  factKind: 2,
  factObjectType: 'node',
  optionalSnapshotFields: ['initial_review_due', 'enforce_priority', 'frontmatter'],
  globalIdSource: 'NativeSyncNodeRecord.object_id',
  snapshotFields: [
    'anchor_link', 'anchor_resolution_status', 'anchor_source_version_id', 'attachments',
    'body_blob_hash', 'text_alternatives', 'text_selection', 'created_at', 'deleted_at', 'desired_retention', 'enable_short_term',
    'hide_title_heading', 'id', 'image_regions', 'image_sources',
    'import_content_fingerprint', 'import_source_fingerprint', 'is_title_manual', 'kind',
    'manual_child_order', 'opening_text', 'parent_id', 'position', 'priority',
    'resource_references', 'reveal', 'sequential_reading_enabled', 'shelved_at', 'title',
    'updated_at', 'virtual_filter'
  ],
  versionIdSource: 'NativeSyncNodeRecord.version_id'
} as const);

export function nodeVersionSnapshotFields(fields: readonly CanonicalField[]) {
  return [...FRAMED_SYNC_NODE_VERSION_FACT.snapshotFields,
    ...FRAMED_SYNC_NODE_VERSION_FACT.optionalSnapshotFields.filter(name => fields.some(field => field.name === name))];
}

function exactFields(fields: readonly CanonicalField[], expected: readonly string[], error: string) {
  const values = new Map(fields.map((field) => [field.name, field.value]));
  if (values.size !== fields.length || values.size !== expected.length ||
      expected.some((name) => !values.has(name))) throw new Error(error);
  return values;
}

function required(fields: ReadonlyMap<string, CanonicalValue>, name: string) {
  const value = fields.get(name);
  if (!value) throw new Error('node_version_fact_field_missing');
  return value;
}

function stringValue(value: CanonicalValue, nullable = false) {
  if (nullable && value.kind === 'null') return null;
  if (value.kind !== 'string') throw new Error('node_version_fact_string_invalid');
  return value.value;
}

function boolValue(value: CanonicalValue, nullable = false) {
  if (nullable && value.kind === 'null') return;
  if (value.kind !== 'bool') throw new Error('node_version_fact_bool_invalid');
}

function numberValue(value: CanonicalValue) {
  if (value.kind === 'null') return;
  if (value.kind !== 'signed' || value.value < BigInt(Number.MIN_SAFE_INTEGER) ||
      value.value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('node_version_fact_number_invalid');
  }
}

function stringList(value: CanonicalValue) {
  if (value.kind !== 'list' || value.value.some((item) => item.kind !== 'string')) {
    throw new Error('node_version_fact_string_list_invalid');
  }
}

function attachments(value: CanonicalValue) {
  if (value.kind !== 'list') throw new Error('node_version_fact_attachments_invalid');
  for (const attachment of value.value) {
    if (attachment.kind !== 'object') throw new Error('node_version_fact_attachments_invalid');
    const fields = exactFields(
      attachment.value, ['attachment_id', 'role'], 'node_version_fact_attachments_invalid'
    );
    stringValue(required(fields, 'attachment_id'));
    stringValue(required(fields, 'role'));
  }
}

function assertSnapshot(value: CanonicalValue, globalId: string, bodyHash: string | null) {
  if (value.kind !== 'object') throw new Error('node_version_fact_snapshot_invalid');
  const fields = exactFields(
    value.value,
    nodeVersionSnapshotFields(value.value),
    'node_version_fact_snapshot_shape_invalid'
  );
  const get = (name: string) => required(fields, name);
  if (fields.has('initial_review_due')) z.iso.datetime({ offset: true }).parse(stringValue(get('initial_review_due')));
  if (fields.has('enforce_priority')) {
    const enforced = get('enforce_priority');
    if (enforced.kind !== 'bool' || !enforced.value || stringValue(get('kind')) !== 'folder') {
      throw new Error('node_version_fact_enforce_priority_invalid');
    }
  }
  if (fields.has('frontmatter') && !stringValue(get('frontmatter'))) throw new Error('node_version_fact_frontmatter_invalid');
  for (const name of [
    'anchor_link', 'anchor_source_version_id', 'deleted_at', 'image_regions', 'image_sources',
    'import_content_fingerprint', 'import_source_fingerprint', 'manual_child_order',
    'opening_text', 'parent_id', 'resource_references', 'reveal', 'shelved_at', 'virtual_filter'
  ]) stringValue(get(name), true);
  for (const name of ['created_at', 'kind', 'title', 'updated_at']) stringValue(get(name));
  for (const name of ['hide_title_heading', 'is_title_manual']) boolValue(get(name));
  for (const name of ['enable_short_term', 'sequential_reading_enabled']) boolValue(get(name), true);
  readNodeRetention(get('desired_retention'));
  for (const name of ['position', 'priority']) numberValue(get(name));
  attachments(get('attachments'));
  const alternativesText = stringValue(get('text_alternatives'), true);
  if (alternativesText !== null) textAlternativesSchema.parse(JSON.parse(alternativesText));
  const selection = stringValue(get('text_selection'), true);
  if (selection !== null) textSelectionSchema.parse(JSON.parse(selection));
  const resolution = stringValue(get('anchor_resolution_status'), true);
  if (resolution !== null && resolution !== 'resolved' &&
      resolution !== 'unmapped_ambiguous' && resolution !== 'unmapped_missing') {
    throw new Error('node_version_fact_anchor_resolution_invalid');
  }
  if (stringValue(get('id')) !== globalId) throw new Error('node_version_fact_snapshot_identity_invalid');
  const snapshotBodyHash = stringValue(get('body_blob_hash'), bodyHash === null);
  if ((snapshotBodyHash !== null && !/^[a-f0-9]{64}$/u.test(snapshotBodyHash)) ||
      (bodyHash !== null && snapshotBodyHash !== bodyHash)) {
    throw new Error('node_version_fact_body_blob_hash_mismatch');
  }
  return stringValue(get('resource_references'), true);
}

export function isFramedSyncNodeIdentityFact(fact: CanonicalFact) {
  return fact.body.some((field) => field.name === 'body_retired' &&
    field.value.kind === 'bool' && field.value.value);
}

export function assertNodeVersionFactShape(fact: CanonicalFact) {
  if (fact.kind !== FRAMED_SYNC_NODE_VERSION_FACT.factKind ||
      fact.objectType !== FRAMED_SYNC_NODE_VERSION_FACT.factObjectType ||
      !fact.globalId || !fact.factId) throw new Error('node_version_fact_identity_invalid');
  const retired = isFramedSyncNodeIdentityFact(fact);
  const snapshot = fact.body.find((field) => field.name === 'snapshot')?.value;
  if (snapshot?.kind !== 'object') throw new Error('node_version_fact_snapshot_invalid');
  const textBlobs = fact.blobs.filter((blob) => blob.role === 1);
  const mainBody = framedSyncMainBodyBlob(fact) ?? (textBlobs.length === 1 ? textBlobs[0] : undefined);
  const bodyBlobs = mainBody ? [mainBody] : [];
  if ((retired ? fact.blobs.length !== 0 : bodyBlobs.length !== 1) ||
      fact.blobs.some((blob) => !blob.required)) {
    throw new Error('node_version_fact_body_blob_invalid');
  }
  const fields = exactFields(
    fact.body, retired ? [...FRAMED_SYNC_NODE_VERSION_FACT.bodyFields, 'body_retired',
      ...fact.body.some(field => field.name === 'body_deleted') ? ['body_deleted'] : []] :
      FRAMED_SYNC_NODE_VERSION_FACT.bodyFields, 'node_version_fact_body_shape_invalid'
  );
  const get = (name: string) => required(fields, name);
  if (fields.has('body_deleted')) boolValue(get('body_deleted'));
  stringList(get('parent_version_ids'));
  for (const name of ['host_name', 'parent_version_id', 'version_created_at']) {
    stringValue(get(name), true);
  }
  stringValue(get('updated_at'));
  boolValue(get('is_tombstone'));
  const tombstone = get('is_tombstone');
  if (retired && tombstone.kind === 'bool' && tombstone.value) throw new Error('node_version_retired_tombstone_invalid');
  const contentHash = stringValue(get('content_hash'));
  if (contentHash === null || !/^[a-f0-9]{64}$/u.test(contentHash) ||
      contentHash !== bytesToHex(fact.sharedStateHash)) {
    throw new Error('node_version_fact_shared_state_hash_mismatch');
  }
  if (isValidatedCompactSnapshot(snapshot.value, fact.globalId, retired, fields.get('body_deleted'))) return;
  const references = readFramedSyncNodeResources(
    assertSnapshot(get('snapshot'), fact.globalId, retired ? null : bytesToHex(bodyBlobs[0]!.sha256))
  );
  const resources = fact.blobs.filter((blob) => blob.role !== 1);
  const snapshotValue = get('snapshot');
  if (snapshotValue.kind !== 'object') throw new Error('node_version_fact_snapshot_invalid');
  const alternativesValue = snapshotValue.value.find((field) => field.name === 'text_alternatives')!.value;
  const alternativesText = stringValue(alternativesValue, true);
  const alternatives = textAlternativesSchema.parse(JSON.parse(alternativesText ?? '[]'));
  const alternativeBlobs = fact.blobs.filter((blob) => blob.role === 1 && blob !== mainBody);
  if (!retired && (alternativeBlobs.length !== alternatives.length || alternatives.some((entry) =>
    !alternativeBlobs.some((blob) => bytesToHex(blob.sha256) === entry.body_blob_hash)))) {
    throw new Error('node_version_fact_body_blob_invalid');
  }
  if (retired) return;
  if (resources.length > 0 && (resources.length !== references.length || references.some((reference) =>
    !resources.some((blob) => bytesToHex(blob.sha256) === reference.contentHash &&
      blob.role === reference.role)))) {
    throw new Error('node_version_fact_resource_blobs_invalid');
  }
}

function isValidatedCompactSnapshot(fields: readonly CanonicalField[], globalId: string,
  retired: boolean, deleted: CanonicalValue | undefined) {
  const compact = fields.find(field => field.name === 'deleted_version_metadata_digest');
  if (!compact) return false;
  const compactFields = exactFields(fields, ['id', 'deleted_version_metadata_digest'],
    'node_version_fact_snapshot_shape_invalid');
  const digest = stringValue(compact.value);
  if (!retired || deleted?.kind !== 'bool' || !deleted.value || !digest || !/^[a-f0-9]{64}$/.test(digest) ||
      stringValue(required(compactFields, 'id')) !== globalId) {
    throw new Error('node_version_compact_identity_invalid');
  }
  return true;
}

/** Body descriptors share the text role; the snapshot identifies the main one. */
export function framedSyncMainBodyBlob(fact: CanonicalFact) {
  const snapshot = fact.body.find((field) => field.name === 'snapshot')?.value;
  if (snapshot?.kind !== 'object') return undefined;
  const hash = snapshot.value.find((field) => field.name === 'body_blob_hash')?.value;
  return hash?.kind === 'string' ? fact.blobs.find((blob) => blob.role === 1 && bytesToHex(blob.sha256) === hash.value) : undefined;
}

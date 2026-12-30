import type { NativeSyncNodeRecord } from '../../platform/nativeSyncContract.js';
import type { KeptTextRange } from '../anchors/keptTextRanges.js';
import { projectNodeResourceLinks } from '../database/nodeResourceReferences.js';
import { hashTextBody } from '../database/textBodyHash.js';
import { NODE_FRONTMATTER_MAX_BYTES } from '../markdown/leadingFrontmatter.js';
import { assertNodeTextFieldsWithinBudget } from '../nodes/nodeTextBudget.js';
import { normalizeNodeTitle } from '../nodes/nodeTitleBudget.js';


import type { DbPort } from './dbPort.js';
import { applyLocalContentEditBranch, type LocalContentEditOptions } from './localContentEditBranch.js';
import { assertLocalContentEditReceipt, recordLocalContentEditReceipt } from './localContentEditReceipt.js';
import { contentEditImageInputHash, localContentEditResources, localContentEditImageSources, parseNewImageReferences, type ContentImageReference } from './localContentEditResources.js';
import { applyLocalNodeVersionsWithDbPort, localNodeVersionsReady, readLocalNodeVersionStates } from './localNodeVersionApply.js';
import { retainSubmittedLocalEdit } from './nodeVersionLocalEditHold.js';
import { collectNodeVersionPayloads } from './nodeVersionPayloadCollector.js';
import { loadCurrentSyncNodeRecord, loadRetainedSyncNodeVersionFact } from './syncNodeGraph.js';
import { loadCurrentSyncNodeRecordsInOneRead } from './syncNodeGraphOneRead.js';
import { topicTextSnapshotHash } from './topicTextSnapshotHash.js';

export interface LocalContentEdit {
  /** Answer-only input uses content as a base witness, never as a replacement. */
  field?: 'reveal';
  reveal?: string | null;
  /** Leading-YAML field written with this edit: omitted keeps the base value, null removes the field. */
  frontmatter?: string | null;
  newImageReferences?: readonly ContentImageReference[];
  /** Places this device's anchors in the same save; never stored with the version or sent to a peer. */
  keptText?: readonly KeptTextRange[];
  baseContent?: string;
  baseVersionId: string;
  versionId: string;
}

type LocalContentEditInput = LocalContentEdit & {
  content: string;
  hideTitleHeading: boolean;
  hostName: string;
  nodeId: string;
  title: string;
  updatedAt: string;
};

/**
 * How a host without its own fast-forward write stores an edit. With `fastForward`, an edit on the node's current
 * version goes through the local write path; `collectInline: false` leaves releasing superseded bodies to the
 * caller; `known` passes the live node check and the base and current records the caller read in this transaction.
 */
export interface LocalContentEditStorage {
  fastForward?: boolean;
  collectInline?: boolean;
  known?: { base: NativeSyncNodeRecord; current: NativeSyncNodeRecord | null };
}

function assertEditWithinBudget(input: LocalContentEditInput) {
  assertNodeTextFieldsWithinBudget(input);
  if (input.frontmatter && new TextEncoder().encode(input.frontmatter).length > NODE_FRONTMATTER_MAX_BYTES) {
    throw new Error('content_edit_frontmatter_too_large');
  }
}

/** Uses the same version graph and resolution as an offline edit arriving from a peer. */
export async function applyLocalContentEdit(port: DbPort, input: LocalContentEditInput,
  applyFastForward?: (record: NativeSyncNodeRecord) => void, options: LocalContentEditOptions = {},
  storage: LocalContentEditStorage = {}) {
  return port.transaction(async (tx) => {
    if (!storage.known) {
      const [live] = await tx.query<{ deleted_at: string | null }>(
        'SELECT deleted_at FROM nodes WHERE id = ?', [input.nodeId]
      );
      if (!live || live.deleted_at) throw new Error('content_edit_node_unavailable');
    }
    const base = storage.known?.base ?? await loadRetainedSyncNodeVersionFact(tx, input.baseVersionId);
    if (!base || base.object_id !== input.nodeId) throw new Error('content_edit_base_unavailable');
    if (input.baseContent !== undefined) {
      const hash = base.snapshot.body_blob_hash ?? (typeof base.body_text === 'string' ? hashTextBody(base.body_text) : null);
      if (hash !== hashTextBody(input.baseContent)) throw new Error('content_edit_base_content_mismatch');
      base.body_text = input.baseContent;
    }
    const stored = await loadRetainedSyncNodeVersionFact(tx, input.versionId, false);
    const current = !stored && storage.known ? storage.known.current : await loadCurrentSyncNodeRecord(tx, input.nodeId, Boolean(stored));
    if (!current) throw new Error('content_edit_current_version_unavailable');
    if (base.body_text === null && typeof current.body_text === 'string' && hashTextBody(current.body_text) === base.snapshot.body_blob_hash) {
      base.body_text = current.body_text;
    }
    input = resolveEditFields(input, base);
    if (input.title !== base.snapshot.title) input = { ...input, title: normalizeNodeTitle(input.title) };
    assertEditWithinBudget(input);
    const added = parseNewImageReferences(input.newImageReferences);
    const imageInputHash = contentEditImageInputHash(added);
    const bodyHash = input.content === base.body_text ? base.snapshot.body_blob_hash : hashTextBody(input.content);
    const sameBody = input.content === base.body_text || bodyHash === base.snapshot.body_blob_hash;
    if (stored) {
      await assertLocalContentEditReceipt(tx, input.versionId, imageInputHash);
      if (!matchesEdit(stored, base, input, bodyHash)) throw new Error('content_edit_version_mismatch');
      if (current.version_id === input.versionId || current.ancestor_version_ids.includes(input.versionId)) {
        return { current, submittedVersionId: input.versionId };
      }
    }
    if (!stored && sameBody && (input.reveal === undefined || input.reveal === base.snapshot.reveal) && added.length === 0
      && (input.frontmatter === undefined || (input.frontmatter || null) === (base.snapshot.frontmatter ?? null))) return { current, submittedVersionId: base.version_id! };
    const reveal = input.reveal === undefined ? base.snapshot.reveal : input.reveal;
    const imageSources = stored?.snapshot.image_sources ?? localContentEditImageSources(current, input.content + '\n' + (reveal ?? ''), added);
    const record = createEditRecord(base, input, sameBody, imageSources,
      stored?.snapshot.resource_references ?? localContentEditResources(base, current, input.content, added, input.reveal));
    await retainSubmittedLocalEdit(tx, input.nodeId, input.baseVersionId, input.versionId);
    const fastForward = current.version_id === input.baseVersionId;
    if (fastForward && applyFastForward) applyFastForward(record);
    else if (!(fastForward && storage.fastForward && !stored && await storeLocally(tx, record))) {
      await applyLocalContentEditBranch(tx, stored?.body_text === null ? record : stored ?? record, options);
    }
    await recordLocalContentEditReceipt(tx, input.versionId, imageInputHash);
    await tx.run('UPDATE node_version_local_proof_state SET proof_revision = proof_revision + 1 WHERE singleton_id = 1');
    if (storage.collectInline !== false) await collectNodeVersionPayloads(tx, input.nodeId, Number.MAX_SAFE_INTEGER);
    const applied = storage.fastForward ? (await loadCurrentSyncNodeRecordsInOneRead(tx, [input.nodeId])).get(input.nodeId)
      : await loadCurrentSyncNodeRecord(tx, input.nodeId, false);
    if (!applied) throw new Error('content_edit_result_unavailable');
    return { current: applied, submittedVersionId: input.versionId };
  });
}

/** Stores a fast-forward edit through the local write path when it qualifies; otherwise the caller takes the branch. */
async function storeLocally(tx: DbPort, record: NativeSyncNodeRecord) {
  const states = await readLocalNodeVersionStates(tx, [record]);
  if (!localNodeVersionsReady([record], states, 'local_mutation')) return false;
  await applyLocalNodeVersionsWithDbPort(tx, [record], 'local_mutation', states);
  return true;
}

function resolveEditFields(input: LocalContentEditInput, base: NativeSyncNodeRecord): LocalContentEditInput {
  if (input.field !== 'reveal') return input;
  if (base.snapshot.body_deleted) throw new Error('content_edit_base_body_unavailable');
  if (typeof base.body_text !== 'string') {
    if (hashTextBody(input.content) !== base.snapshot.body_blob_hash) throw new Error('content_edit_base_body_unavailable');
    base.body_text = input.content;
  }
  return { ...input, content: base.body_text, title: base.snapshot.title,
    hideTitleHeading: base.snapshot.hide_title_heading ?? false };
}

function createEditRecord(base: NativeSyncNodeRecord, input: LocalContentEditInput,
  sameBody: boolean, imageSources: string | null, resources?: string): NativeSyncNodeRecord {
  const snapshot = {
    ...base.snapshot,
    ...(resources === undefined ? {} : { resource_references: resources, attachments: projectNodeResourceLinks(resources) }),
    image_sources: imageSources,
    body_blob_hash: null,
    content: input.content,
    ...(input.reveal === undefined ? {} : { reveal: input.reveal }),
    hide_title_heading: input.hideTitleHeading,
    title: input.title,
    updated_at: input.updatedAt,
    text_selection: sameBody
      ? base.snapshot.text_selection ?? { version_id: base.version_id!, created_at: base.version_created_at! }
      : { version_id: input.versionId, created_at: input.updatedAt }
  };
  if (input.frontmatter === null || input.frontmatter === '') delete snapshot.frontmatter;
  else if (input.frontmatter !== undefined) snapshot.frontmatter = input.frontmatter;
  delete snapshot.body_deleted;
  delete snapshot.text_alternatives;
  const record: NativeSyncNodeRecord = {
    ...base,
    ancestor_version_ids: [input.baseVersionId, ...base.ancestor_version_ids],
    body_text: input.content,
    content_hash: topicTextSnapshotHash(snapshot),
    host_name: input.hostName,
    parent_version_id: input.baseVersionId,
    parent_version_ids: [input.baseVersionId],
    snapshot,
    updated_at: input.updatedAt,
    version_created_at: input.updatedAt,
    version_id: input.versionId
  };
  delete record.alternative_bodies;
  return record;
}

function matchesEdit(stored: NativeSyncNodeRecord, base: NativeSyncNodeRecord,
  input: LocalContentEditInput, bodyHash: string | null | undefined) {
  return stored.parent_version_id === input.baseVersionId
    && stored.object_id === base.object_id
    && stored.host_name === input.hostName
    && (stored.body_text === input.content || stored.snapshot.body_blob_hash === (bodyHash ?? hashTextBody(input.content)))
    && stored.snapshot.reveal === (input.reveal === undefined ? base.snapshot.reveal : input.reveal)
    && stored.snapshot.title === input.title
    && (stored.snapshot.frontmatter ?? null) === (input.frontmatter === undefined
      ? base.snapshot.frontmatter ?? null : input.frontmatter || null)
    && stored.snapshot.hide_title_heading === input.hideTitleHeading
    && stored.updated_at === input.updatedAt;
}

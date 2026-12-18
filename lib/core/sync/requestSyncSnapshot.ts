import { bytesToHex } from '@noble/hashes/utils.js';

import { writeDailyFlowTableSnapshot } from './dailyFlowTableSnapshot.js';
import type { DbPort } from './dbPort.js';
import type { CanonicalBlob } from './framedSyncCanonicalManifest.js';
import { hasInlineTextBody, loadFramedExternalDocumentBody } from './framedSyncExternalDocumentBody.js';
import { revalidateFramedSyncInventorySource, requiredFramedSyncNodeVersionIds,
  type FramedSyncInventoryDifference } from './framedSyncInventory.js';
import { readFramedSyncInventoryEntry } from './framedSyncInventoryRead.js';
import { parseFramedSyncNodeChildIdentity, selectFramedSyncNodeChildFact } from './framedSyncNodeChildFact.js';
import { projectFramedSyncNodeIdentityFact, projectFramedSyncNodeRecord } from './framedSyncNodeProjection.js';
import { selectFramedSyncObjectStateFact } from './framedSyncObjectStateFact.js';
import { selectFramedSyncRelationReviewFactsWithDbPort } from './framedSyncRelationReviewSelection.js';
import { loadTopicAlternativeBody } from './framedTopicAlternativeBody.js';
import type { RequestSyncFiles } from './requestSyncFiles.js';
import { selectRequestSyncNodeSource } from './requestSyncSelection.js';
import { assertSyncGroupLocalPublicationAllowed } from './syncGroupLocalAdoption.js';
import { loadRetainedSyncNodeVersionFact } from './syncNodeGraph.js';
import { isNodeVersionIdentityOnly } from './syncNodeVersionHistory.js';

async function writeNodes(db: DbPort, difference: FramedSyncInventoryDifference, files: RequestSyncFiles) {
  const requested = requiredFramedSyncNodeVersionIds(difference);
  const held = new Set((difference.need.heldBodyHashes ?? []).map(hash => bytesToHex(hash)));
  const carry = async (blob: CanonicalBlob, data: Uint8Array) => {
    await files.writeBody(blob, data);
    if (blob.byteLength && held.has(bytesToHex(blob.sha256))) files.omitBody(blob);
  };
  for (const id of requested) {
    const scope = difference.sourceSnapshot.permanentlyDeleted ? 'deletion-only' : undefined;
    const record = await loadRetainedSyncNodeVersionFact(db, id, false, scope);
    if (!record || record.object_id !== difference.globalId) throw new Error(`request_sync_version_missing:${id}`);
    if (isNodeVersionIdentityOnly(record)) {
      await files.writeFact(projectFramedSyncNodeIdentityFact(record));
      continue;
    }
    const projection = projectFramedSyncNodeRecord(record);
    const fact = projection.manifest.facts[0];
    const body = fact?.blobs.find(blob => blob.role === 1);
    if (!fact || !body) throw new Error('request_sync_body_descriptor_missing');
    await carry(body, projection.bodyBlob);
    for (const alternative of projection.alternativeBodyBlobs ?? []) await carry(alternative.blob, alternative.data);
    await files.writeFact(fact);
  }
  const related = await selectFramedSyncRelationReviewFactsWithDbPort(db, difference);
  if (related.kind === 'deferred') throw new Error('framed_sync_source_changed');
  for (const fact of related.facts) await files.writeFact(fact);
  for (const id of difference.need.stateFactIds ?? []) {
    const fact = await selectFramedSyncNodeChildFact(db, difference.globalId, id);
    for (const blob of fact.blobs) await files.writeBody(blob,
      await loadTopicAlternativeBody(db, parseFramedSyncNodeChildIdentity(id).globalId, blob));
    await files.writeFact(fact);
  }
}

/** Called only inside the host's independent read snapshot, never across network I/O. */
export async function writeRequestSyncSnapshot(db: DbPort, difference: FramedSyncInventoryDifference,
  files: RequestSyncFiles) {
  if (difference.direction !== 'local_to_remote') throw new Error('request_sync_direction_invalid');
  await assertSyncGroupLocalPublicationAllowed(db);
  const entry = await readFramedSyncInventoryEntry(db, difference);
  if (!entry) throw new Error('framed_sync_source_changed');
  if (difference.objectType === 'daily_flow') {
    if (revalidateFramedSyncInventorySource({ currentSource: [entry], differences: [difference],
      direction: 'local_to_remote' }).deferredObjects.length) throw new Error('framed_sync_source_changed');
    await writeDailyFlowTableSnapshot(db, difference, files);
    return entry;
  }
  if (difference.objectType === 'node') {
    const selected = await selectRequestSyncNodeSource(db, entry, difference);
    await writeNodes(db, { ...difference, sourceSnapshot: selected }, files);
    return selected;
  }
  const validation = revalidateFramedSyncInventorySource({ currentSource: [entry],
    differences: [difference], direction: 'local_to_remote' });
  if (validation.deferredObjects.length || !entry) throw new Error('framed_sync_source_changed');
  for (const id of difference.need.stateFactIds?.length ? difference.need.stateFactIds : entry.stateFactIds ?? []) {
    const fact = await selectFramedSyncObjectStateFact(db, difference, id);
    for (const blob of fact.blobs) {
      if (fact.objectType === 'node_text_alternative') {
        await files.writeBody(blob, await loadTopicAlternativeBody(db, fact.globalId, blob));
      } else {
        if (blob.role !== 5 || !hasInlineTextBody(fact.objectType)) throw new Error('request_sync_body_role_invalid');
        await files.writeBody(blob, await loadFramedExternalDocumentBody(db, fact.globalId, blob, fact.objectType));
      }
    }
    await files.writeFact(fact);
  }
  return entry;
}

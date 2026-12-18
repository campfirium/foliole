import { bytes, list, row, text } from './framedSyncDecodedValues.js';
import type {
  FramedSyncInventoryDifference,
  FramedSyncInventoryEntry
} from './framedSyncInventory.js';
import { requiredFramedSyncNodeVersionIds } from './framedSyncInventory.js';
import {
  encodeValidatedProtocolMessage,
  type ValidatedProtocolMessage
} from './framedSyncProtocolCodec.js';
import { readFramedSyncRequestedResources } from './framedSyncResourceRequest.js';

export type FramedSyncRequestedFact = Readonly<{
  factId: string;
  globalId: string;
  kind: 1 | 2 | 3 | 4;
  objectType: string;
}>;

function identity(globalId: string, factId: string, kind: FramedSyncRequestedFact['kind'], objectType: string) {
  return { factId, globalId, kind, objectType };
}

export function projectFramedSyncDifferenceRequest(input: {
  difference: FramedSyncInventoryDifference;
  roundId: Uint8Array;
}) {
  const payload = projectFramedSyncDifferenceRequestPayload(input);
  return { encoded: encodeValidatedProtocolMessage('difference_request', payload), payload };
}

export function projectFramedSyncDifferenceRequestPayload(input: {
  difference: FramedSyncInventoryDifference;
  roundId: Uint8Array;
}) {
  const { difference } = input;
  if (difference.direction !== 'remote_to_local') {
    throw new Error('framed_sync_difference_request_direction_invalid');
  }
  const versionIds = new Set(difference.objectType === 'node' ? requiredFramedSyncNodeVersionIds(difference) : []);
  const facts = [
    ...(difference.need.stateFactIds ?? [])
      .map((id) => identity(difference.globalId, id, 1, difference.objectType)),
    ...[...versionIds].map((id) => identity(difference.globalId, id, 2, difference.objectType)),
    ...difference.need.requiredRelationIds.map((id) => identity(difference.globalId, id, 3, difference.objectType)),
    ...difference.need.reviewFactIds.map((id) => identity(difference.globalId, id, 4, difference.objectType))
  ];
  const payload = {
    globalId: difference.globalId,
    objectType: difference.objectType,
    currentVersionId: difference.sourceSnapshot.currentVersionId ?? '',
    blobHashes: difference.need.resourceHashes,
    heldBodyHashes: difference.need.heldBodyHashes ?? [],
    facts,
    resources: [],
    sourceStateHash: difference.sourceSnapshot.sharedStateHash,
    roundId: input.roundId
  };
  return payload;
}

export function decodeFramedSyncDifferenceRequest(message: ValidatedProtocolMessage) {
  if (message.payloadCase !== 'difference_request') {
    throw new Error('framed_sync_difference_request_required');
  }
  const payload = row(message.payload);
  const facts = list(payload.facts).map((value): FramedSyncRequestedFact => {
    const fact = row(value);
    const kind = Number(fact.kind);
    if (kind !== 1 && kind !== 2 && kind !== 3 && kind !== 4) {
      throw new Error('framed_sync_difference_request_fact_kind_invalid');
    }
    const objectType = text(fact.objectType, 'object_type');
    if (objectType !== 'node' && kind !== 1) throw new Error('framed_sync_difference_request_object_type_invalid');
    return {
      factId: text(fact.factId, 'fact_id'),
      globalId: text(fact.globalId, 'global_id'),
      kind,
      objectType
    };
  });
  return {
    blobHashes: list(payload.blobHashes).map((value) => bytes(value, 'blob_hash').slice()),
    facts,
    ...(list(payload.heldBodyHashes ?? []).length ? { heldBodyHashes: list(payload.heldBodyHashes)
      .map((value) => bytes(value, 'held_body_hash').slice()) } : {}),
    globalId: typeof payload.globalId === 'string' ? payload.globalId : '',
    objectType: typeof payload.objectType === 'string' ? payload.objectType : '',
    currentVersionId: typeof payload.currentVersionId === 'string' ? payload.currentVersionId : '',
    resources: readFramedSyncRequestedResources(payload.resources),
    roundId: bytes(payload.roundId, 'round_id').slice(),
    ...(bytes(payload.sourceStateHash ?? new Uint8Array(), 'source_state_hash').length ?
      { sourceStateHash: bytes(payload.sourceStateHash, 'source_state_hash').slice() } : {})
  };
}

export function resolveFramedSyncDifferenceRequest(
  current: FramedSyncInventoryEntry,
  request: ReturnType<typeof decodeFramedSyncDifferenceRequest>
): FramedSyncInventoryDifference {
  if (request.resources.length) throw new Error('framed_sync_database_request_required');
  if (request.globalId !== current.globalId || request.objectType !== current.objectType) {
    throw new Error('framed_sync_difference_request_identity_mismatch');
  }
  if (current.objectType !== 'node' && (request.currentVersionId !== (current.currentVersionId ?? '') ||
      !request.sourceStateHash || hex(request.sourceStateHash) !== hex(current.sharedStateHash))) {
    throw new Error('framed_sync_difference_request_source_changed');
  }
  if (request.facts.some((fact) =>
    fact.objectType !== current.objectType || fact.globalId !== current.globalId)) {
    throw new Error('framed_sync_difference_request_identity_mismatch');
  }
  const ids = (kind: FramedSyncRequestedFact['kind']) =>
    request.facts.filter((fact) => fact.kind === kind).map((fact) => fact.factId);
  const frontierFactIds = ids(2);
  const stateFactIds = ids(1);
  const requiredRelationIds = ids(3);
  const reviewFactIds = ids(4);
  assertSame(frontierFactIds, current.frontierFactIds);
  assertSame(requiredRelationIds, current.requiredRelationIds);
  assertSame(reviewFactIds, current.reviewFactIds);
  assertSame(stateFactIds, current.stateFactIds ?? []);
  assertSame(request.blobHashes.map(hex), current.resourceHashes.map(hex));
  return {
    direction: 'local_to_remote',
    globalId: current.globalId,
    need: {
      frontierFactIds,
      requiredRelationIds,
      resourceHashes: request.blobHashes,
      ...(request.heldBodyHashes ? { heldBodyHashes: request.heldBodyHashes } : {}),
      reviewFactIds,
      stateFactIds,
      sharedState: frontierFactIds.length > 0 || (current.objectType !== 'node' && stateFactIds.length > 0)
    },
    objectType: current.objectType,
    sourceSnapshot: current.objectType === 'node' ? { ...current, currentVersionId: request.currentVersionId } : current
  };
}

function assertSame(requested: readonly string[], current: readonly string[]) {
  const values = new Set(current);
  if (new Set(requested).size !== requested.length || requested.some((value) => !values.has(value))) {
    throw new Error('framed_sync_difference_request_source_changed');
  }
}

const hex = (value: Uint8Array) => [...value]
  .map((byte) => byte.toString(16).padStart(2, '0')).join('');

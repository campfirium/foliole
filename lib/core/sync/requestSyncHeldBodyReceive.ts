import { bytesToHex } from '@noble/hashes/utils.js';

import type { CanonicalBlob } from './framedSyncCanonicalManifest.js';
import type { FramedSyncInventoryNeed } from './framedSyncInventory.js';
import type { RequestSyncFiles } from './requestSyncFiles.js';
import { restoreHeldBodies } from './requestSyncHeldBodies.js';
import type { RequestSyncDatabaseHost } from './requestSyncObjectEndpoint.js';
import type { RequestSyncObjectHeader } from './requestSyncObjectMessages.js';

/**
 * Fills the request scratch with the omitted bodies before apply, so later retention cannot affect them.
 * A pull passes its own need: the peer may only omit what this device reported as held.
 */
export async function completeHeldBodies(host: RequestSyncDatabaseHost, files: RequestSyncFiles,
  received: RequestSyncObjectHeader & { omittedBodies?: readonly CanonicalBlob[] },
  need: FramedSyncInventoryNeed | undefined, signal?: AbortSignal) {
  const { omittedBodies, ...header } = received;
  if (!omittedBodies) return { header, complete: true };
  if (need) {
    const reported = new Set((need.heldBodyHashes ?? []).map(hash => bytesToHex(hash)));
    if (omittedBodies.some(blob => !reported.has(bytesToHex(blob.sha256)))) {
      throw new Error('request_sync_body_omission_unrequested');
    }
  }
  const complete = await host.readSnapshot(db => restoreHeldBodies(db, header.globalId, omittedBodies,
    (blob, bytes) => files.writeBody(blob, bytes)), signal);
  return { header, complete };
}

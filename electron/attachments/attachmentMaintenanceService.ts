import fs from 'node:fs';

import { ATTACHMENT_PARTIAL_IDLE_MS, maintainAttachments } from '../../lib/core/attachments/attachmentMaintenance.js';
import { requeueMissingObservedAttachments } from '../../lib/core/attachments/attachmentReferenceCache.js';
import { attachmentDatabaseRevision } from '../../lib/core/attachments/attachmentReferenceSnapshot.js';
import { recordFramedSyncResourceAvailability } from '../../lib/core/database/framedSyncResourceAvailability.js';
import type { AttachmentDeleteRequest, AttachmentDeleteResult, AttachmentMaintenanceResult, AttachmentMaintenanceStatus,
  AttachmentObservationRequest, AttachmentObservationResult, AttachmentStatusRequest, AttachmentMaintenanceRequest } from '../../lib/platform/attachmentMaintenanceContract.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { resolveRuntimeDataPaths } from '../database/runtimeDataPaths.js';

import { attachmentDatabaseGeneration, readAttachmentObservationState, writeAttachmentObservationState } from './attachmentMaintenanceState.js';
import { readDesktopObservationReferences } from './attachmentObservationReferences.js';
import { listIdleAttachmentPartials, removeIdleAttachmentPartial } from './attachmentPartialFiles.js';
import { attachmentFileAvailable, attachmentTrashDirectory, inventoryAttachmentDirectory, moveAttachmentToTrash,
  removeTrashedAttachment, restoreAttachmentFromTrash } from './attachmentTrashFiles.js';

export function runDesktopAttachmentMaintenance(request: AttachmentObservationRequest, signal?: AbortSignal): Promise<AttachmentObservationResult>;
// eslint-disable-next-line no-redeclare -- Action-specific TypeScript overloads share one implementation.
export function runDesktopAttachmentMaintenance(request: AttachmentDeleteRequest, signal?: AbortSignal): Promise<AttachmentDeleteResult>;
// eslint-disable-next-line no-redeclare -- Action-specific TypeScript overloads share one implementation.
export function runDesktopAttachmentMaintenance(request: AttachmentStatusRequest, signal?: AbortSignal): Promise<AttachmentMaintenanceStatus>;
// eslint-disable-next-line no-redeclare -- Action-specific TypeScript overloads share one implementation.
export function runDesktopAttachmentMaintenance(request: AttachmentMaintenanceRequest, signal?: AbortSignal): Promise<AttachmentMaintenanceResult>;
// eslint-disable-next-line no-redeclare -- Action-specific TypeScript overloads share one implementation.
export async function runDesktopAttachmentMaintenance(request: AttachmentMaintenanceRequest, signal?: AbortSignal) {
  // The attachment folder is a library setting, so reading it takes the connection too.
  const { assetsDir } = await runWithDatabaseConnectionOwner(resolveRuntimeDataPaths);
  const now = new Date();
  const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  const currentDatabasePath = () => openDatabaseConnection().dbPath;
  const withStableRevision = <T>(revision: string, action: () => Promise<T>) => runWithDatabaseConnectionOwner(() => {
    const connection = openDatabaseConnection();
    const db = createBetterSqliteDbPort(connection.sqlite, { name: 'attachment-maintenance-commit' });
    return db.transaction(async (tx) => {
      if (revision !== await attachmentDatabaseRevision(tx)) throw new Error('attachment_scan_database_changed');
      signal?.throwIfAborted();
      return action();
    });
  });
  return maintainAttachments({
    generation: () => runWithDatabaseConnectionOwner(() =>
      attachmentDatabaseGeneration(currentDatabasePath())),
    // Bodies are parsed in a worker and cached by body hash, so listing and deleting never parse the library on
    // the main process; a later read parses only the bodies that changed.
    references: () => readDesktopObservationReferences(signal),
    inventory: async (trash) => inventoryAttachmentDirectory(trash ? attachmentTrashDirectory(assetsDir) : assetsDir),
    readState: () => runWithDatabaseConnectionOwner(() =>
      readAttachmentObservationState(currentDatabasePath())),
    writeState: (state) => runWithDatabaseConnectionOwner(() => {
      signal?.throwIfAborted();
      writeAttachmentObservationState(currentDatabasePath(), state);
    }),
    withStableRevision,
    move: async (key, trash) => {
      (trash ? moveAttachmentToTrash : restoreAttachmentFromTrash)(assetsDir, key);
      await updateAvailability(assetsDir, key);
    },
    recordObservation: (revision, state, missing) => withStableRevision(revision, async () => {
      const path = currentDatabasePath();
      if (attachmentDatabaseGeneration(path) !== state.databaseGeneration) throw new Error('attachment_scan_database_replaced');
      signal?.throwIfAborted();
      writeAttachmentObservationState(path, state);
      // An absent folder means unmounted or relocated storage, not files to download again.
      if (missing.length && fs.existsSync(assetsDir)) {
        await requeueMissingObservedAttachments(
          createBetterSqliteDbPort(openDatabaseConnection().sqlite), missing);
      }
    }),
    removeTrash: async (key) => {
      removeTrashedAttachment(assetsDir, key);
      await updateAvailability(assetsDir, key);
    },
    idlePartials: async () => listIdleAttachmentPartials(assetsDir, ATTACHMENT_PARTIAL_IDLE_MS),
    removeIdlePartial: async (hash) => removeIdleAttachmentPartial(assetsDir, hash, ATTACHMENT_PARTIAL_IDLE_MS)
  }, request, day, signal);
}

function updateAvailability(assetsDir: string, key: string) {
  return runWithDatabaseConnectionOwner(() => recordFramedSyncResourceAvailability(
    createBetterSqliteDbPort(openDatabaseConnection().sqlite), [key.slice(0, 64)],
    attachmentFileAvailable(assetsDir, key)));
}

import { ATTACHMENT_PARTIAL_IDLE_MS, maintainAttachments, type AttachmentMaintenancePort } from '../../../../../lib/core/attachments/attachmentMaintenance';
import { requeueMissingObservedAttachments } from '../../../../../lib/core/attachments/attachmentReferenceCache';
import { attachmentDatabaseRevision } from '../../../../../lib/core/attachments/attachmentReferenceSnapshot';
import type { DbPort } from '../../../../../lib/core/sync/dbPort';
import type { AttachmentDeleteRequest, AttachmentDeleteResult, AttachmentMaintenanceResult, AttachmentMaintenanceStatus,
  AttachmentObservationRequest, AttachmentObservationResult, AttachmentStatusRequest, AttachmentMaintenanceRequest,
  AttachmentObservationState } from '../../../../../lib/platform/attachmentMaintenanceContract';
import { FolioleCompanionSync } from '../../companionWorkspaceRuntimeRepository';

import type { CapacitorCompanionDatabaseOwner } from './capacitorCompanionDatabaseOwner';
import { companionAttachmentFileOperation } from './companionAttachmentFileOperation';
import { readCompanionObservationReferences } from './companionAttachmentObservation';
import { timeCompanionAttachment } from './companionAttachmentTiming';
import { getIosCompanionDatabaseOwner } from './iosCompanionDatabaseBootstrap';

// Native observation state is shared even when the database owner changes.
let maintenanceTail: Promise<unknown> = Promise.resolve();

export function runWithCompanionAttachmentMaintenance<T>(action: () => Promise<T>): Promise<T> {
  const run = maintenanceTail.then(action);
  maintenanceTail = run.catch(() => undefined);
  return run;
}

/** The local calendar day that gates the once-per-day attachment observation. */
export function companionAttachmentDay(now: Date) {
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

export function runCompanionAttachmentMaintenance(request: AttachmentObservationRequest, signal?: AbortSignal): Promise<AttachmentObservationResult>;
// eslint-disable-next-line no-redeclare -- Action-specific TypeScript overloads share one implementation.
export function runCompanionAttachmentMaintenance(request: AttachmentDeleteRequest, signal?: AbortSignal): Promise<AttachmentDeleteResult>;
// eslint-disable-next-line no-redeclare -- Action-specific TypeScript overloads share one implementation.
export function runCompanionAttachmentMaintenance(request: AttachmentStatusRequest, signal?: AbortSignal): Promise<AttachmentMaintenanceStatus>;
// eslint-disable-next-line no-redeclare -- Action-specific TypeScript overloads share one implementation.
export function runCompanionAttachmentMaintenance(request: AttachmentMaintenanceRequest, signal?: AbortSignal): Promise<AttachmentMaintenanceResult>;
// eslint-disable-next-line no-redeclare -- Action-specific TypeScript overloads share one implementation.
export function runCompanionAttachmentMaintenance(request: AttachmentMaintenanceRequest, signal?: AbortSignal) {
  const owner = getIosCompanionDatabaseOwner();
  return runWithCompanionAttachmentMaintenance(() => timeCompanionAttachment(request.action, () => maintain(owner, request, signal)));
}

function maintain(owner: CapacitorCompanionDatabaseOwner, request: AttachmentMaintenanceRequest, signal?: AbortSignal) {
  const files: typeof FolioleCompanionSync.maintainAttachmentFiles = args =>
    timeCompanionAttachment(`file.${args.operation}`, () => FolioleCompanionSync.maintainAttachmentFiles(args));
  const day = companionAttachmentDay(new Date());
  const assertOwner = () => {
    signal?.throwIfAborted();
    if (getIosCompanionDatabaseOwner() !== owner) throw new Error('attachment_scan_database_replaced');
  };
  const generation = async () => {
    assertOwner();
    const result = await files({ operation: 'generation', databasePath: owner.databasePath });
    assertOwner();
    if (!result.generation) throw new Error('attachment_database_generation_missing');
    return result.generation;
  };
  const writeState = async (state: AttachmentObservationState) => {
    assertOwner();
    await files({ operation: 'write-state', state: JSON.stringify(state) });
    assertOwner();
  };
  const revision = companionAttachmentRevisionGuard(owner, assertOwner, attachmentDatabaseRevision);
  let checked: { revision: string; storageKeys: string[] } | null = null;
  const updateAvailability = companionAttachmentFileOperation(owner, files, revision.write, signal, async () => checked);
  return maintainAttachments({
    generation,
    // Bodies are parsed once and cached by hash, so every action reads references incrementally.
    references: async () => {
      checked = await readCompanionObservationReferences(owner, generation, signal);
      return checked;
    },
    inventory: async (trash) => {
      const result = await files({ operation: 'inventory', trash });
      if (!result.files) throw new Error('attachment_inventory_missing');
      return result.files;
    },
    readState: async () => {
      const { state } = await files({ operation: 'read-state' });
      return state ? JSON.parse(state) as AttachmentObservationState : null;
    },
    writeState,
    recordObservation: async (snapshotRevision, state, missing) => {
      if (await generation() !== state.databaseGeneration) throw new Error('attachment_scan_database_replaced');
      if (missing.length) {
        await revision.commit(snapshotRevision, db => requeueMissingObservedAttachments(db, missing));
      } else await owner.read(db => revision.check(db, snapshotRevision));
      // Counts are advisory. A later move still has to revalidate the reference revision.
      await writeState(state);
    },
    withStableRevision: revision.withStableRevision,
    move: (storageKey, trash) => updateAvailability('move', storageKey, trash),
    removeTrash: (storageKey) => updateAvailability('remove-trash', storageKey),
    idlePartials: async () => {
      const { partials } = await files({ operation: 'idle-partials', idleMs: ATTACHMENT_PARTIAL_IDLE_MS });
      if (!partials) throw new Error('attachment_partials_missing');
      return partials;
    },
    removeIdlePartial: async (contentHash) => {
      assertOwner();
      await files({ operation: 'remove-idle-partial', contentHash, idleMs: ATTACHMENT_PARTIAL_IDLE_MS });
    }
  }, request, day, signal);
}

function companionAttachmentRevisionGuard(owner: CapacitorCompanionDatabaseOwner, assertOwner: () => void,
  readRevision: (db: DbPort) => Promise<string>) {
  let activeDb: DbPort | undefined;
  let expectedRevision: string | undefined;
  const check = async (db: DbPort, snapshotRevision: string) => {
    assertOwner();
    if ((expectedRevision ?? snapshotRevision) !== await readRevision(db)) {
      throw new Error('attachment_scan_database_changed');
    }
    assertOwner();
  };
  const commit = <T>(snapshotRevision: string, action: (db: DbPort) => Promise<T>) => owner.runWriterSequence(async (db, commitWrite) => {
    const result = await commitWrite(async tx => {
      await check(tx, snapshotRevision);
      return action(tx);
    });
    expectedRevision = await readRevision(db);
    return result;
  }, { kind: 'business' });
  const withStableRevision: AttachmentMaintenancePort['withStableRevision'] = (snapshotRevision, action) =>
    commit(snapshotRevision, tx => timeCompanionAttachment('protected-write', async () => {
      activeDb = tx;
      try { return await action(); }
      finally { activeDb = undefined; }
    }));
  return { check, commit, withStableRevision,
    write: <T>(action: (db: DbPort) => Promise<T>) => activeDb ? action(activeDb) : owner.runWriter(action, { kind: 'business' }) };
}

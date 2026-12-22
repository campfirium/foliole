import { ATTACHMENT_DELETE_BATCH } from '../../platform/attachmentMaintenanceContract.js';
import type {
  AttachmentDeleteResult, AttachmentFileEntry, AttachmentMaintenanceRequest, AttachmentMaintenanceStatus,
  AttachmentObservationState, AttachmentMaintenanceResult, AttachmentObservationRequest, AttachmentObservationResult,
  AttachmentDeleteRequest, AttachmentStatusRequest
} from '../../platform/attachmentMaintenanceContract.js';

/** An interrupted transfer resumes well within a day; a partial untouched for longer is not being received. */
export const ATTACHMENT_PARTIAL_IDLE_MS = 24 * 60 * 60 * 1000;

/**
 * `move(key, true)` puts a file in the staging folder and `removeTrash` deletes it from there. A deletion is
 * those two steps back to back; a file found in staging later (an interrupted deletion, or the former
 * user-visible cleanup folder) goes back to the attachment folder, because only references decide deletion.
 */
export interface AttachmentMaintenancePort {
  generation(): Promise<string>;
  references(): Promise<{ revision: string; storageKeys: string[] } | null>;
  inventory(trash: boolean): Promise<AttachmentFileEntry[]>;
  readState(): Promise<AttachmentObservationState | null>;
  writeState(state: AttachmentObservationState): Promise<void>;
  withStableRevision<T>(revision: string, action: () => Promise<T>): Promise<T>;
  move(storageKey: string, toTrash: boolean): Promise<void>;
  recordObservation(revision: string, state: AttachmentObservationState, missing: string[]): Promise<void>;
  removeTrash(storageKey: string): Promise<void>;
  /** Content hashes of partially received files not written for `ATTACHMENT_PARTIAL_IDLE_MS`. */
  idlePartials(): Promise<string[]>;
  /** Removes one, unless it is being received or was written again since it was listed. */
  removeIdlePartial(contentHash: string): Promise<void>;
}

export function maintainAttachments(port: AttachmentMaintenancePort, request: AttachmentObservationRequest,
  day: string, signal?: AbortSignal): Promise<AttachmentObservationResult>;
// eslint-disable-next-line no-redeclare -- Action-specific TypeScript overloads share one implementation.
export function maintainAttachments(port: AttachmentMaintenancePort, request: AttachmentDeleteRequest,
  day: string, signal?: AbortSignal): Promise<AttachmentDeleteResult>;
// eslint-disable-next-line no-redeclare -- Action-specific TypeScript overloads share one implementation.
export function maintainAttachments(port: AttachmentMaintenancePort, request: AttachmentStatusRequest,
  day: string, signal?: AbortSignal): Promise<AttachmentMaintenanceStatus>;
// eslint-disable-next-line no-redeclare -- Action-specific TypeScript overloads share one implementation.
export function maintainAttachments(port: AttachmentMaintenancePort, request: AttachmentMaintenanceRequest,
  day: string, signal?: AbortSignal): Promise<AttachmentMaintenanceResult>;
// eslint-disable-next-line no-redeclare -- Action-specific TypeScript overloads share one implementation.
export async function maintainAttachments(
  port: AttachmentMaintenancePort, request: AttachmentMaintenanceRequest, day: string, signal?: AbortSignal
): Promise<AttachmentMaintenanceResult> {
  const generation = await port.generation();
  const stored = await port.readState();
  validateObservationState(stored);
  const state = stateForGeneration(stored, generation);
  await returnStagedFiles(port, state, signal);
  if (request.action === 'configure') {
    const threshold = request.settings.observationThreshold;
    if (!Number.isSafeInteger(threshold) || threshold < 1 || typeof request.settings.automatic !== 'boolean') {
      throw new Error('attachment_maintenance_settings_invalid');
    }
    Object.assign(state, request.settings);
    await port.writeState(state);
  }
  if (request.action === 'unreferenced') {
    const found = await unreferencedFiles(port, state, signal);
    return { ...await status(port, state), ...(found ? { unreferenced: found.files } : {}) };
  }
  if (request.action === 'delete-files') return deleteUnreferenced(port, state, request.storageKeys, signal);
  if (request.action === 'observe') {
    return { observationComplete: await observeAndClean(port, state, day, signal) };
  }
  return status(port, state);
}

function validateObservationState(state: AttachmentObservationState | null) {
  if (state === null) return;
  if (!state || typeof state !== 'object' || typeof state.databaseGeneration !== 'string'
    || typeof state.automatic !== 'boolean' || !Number.isSafeInteger(state.observationThreshold)
    || state.observationThreshold < 1 || (state.lastObservationDay !== null && typeof state.lastObservationDay !== 'string')
    || !state.counts || typeof state.counts !== 'object' || Array.isArray(state.counts)
    || !Object.values(state.counts).every((count) => Number.isSafeInteger(count) && count >= 0)) {
    throw new Error('attachment_observation_state_invalid');
  }
}

function stateForGeneration(stored: AttachmentObservationState | null, generation: string): AttachmentObservationState {
  return { automatic: stored?.automatic ?? false, observationThreshold: stored?.observationThreshold ?? 30,
    databaseGeneration: generation, lastObservationDay: stored?.lastObservationDay ?? null,
    counts: stored?.databaseGeneration === generation ? { ...stored.counts } : {} };
}

/** Restored files start their unused days again from zero. */
async function returnStagedFiles(port: AttachmentMaintenancePort, state: AttachmentObservationState, signal?: AbortSignal) {
  const staged = await port.inventory(true);
  if (!staged.length) return;
  for (const file of staged) {
    signal?.throwIfAborted();
    await port.move(file.storageKey, false);
    delete state.counts[file.storageKey];
  }
  await port.writeState(state);
}

async function observeAndClean(port: AttachmentMaintenancePort, state: AttachmentObservationState, day: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const snapshot = await port.references();
  if (snapshot === null) return false;
  const files = await port.inventory(false);
  const references = new Set(snapshot.storageKeys);
  const present = new Set(files.map((file) => file.storageKey));
  const missing = snapshot.storageKeys.filter((key) => !present.has(key));
  const increment = state.lastObservationDay !== day;
  const counts: Record<string, number> = {};
  for (const file of files) {
    counts[file.storageKey] = references.has(file.storageKey) ? 0 : (state.counts[file.storageKey] ?? 0) + Number(increment);
  }
  signal?.throwIfAborted();
  state.counts = counts;
  if (increment) state.lastObservationDay = day;
  await port.recordObservation(snapshot.revision, state, missing);
  if (increment && state.automatic) {
    const due = files.filter((entry) => counts[entry.storageKey]! >= state.observationThreshold).map((entry) => entry.storageKey);
    for (let offset = 0; offset < due.length; offset += ATTACHMENT_DELETE_BATCH) {
      await deleteUnreferenced(port, state, due.slice(offset, offset + ATTACHMENT_DELETE_BATCH), signal);
    }
  }
  if (increment) await removeAbandonedPartials(port, missing, signal);
  return true;
}

/**
 * A partial is only useful while a topic still misses that content. Its topic can lose the reference, or the file
 * can arrive another way; nothing receives it again after that, so nothing else would ever remove it. This is
 * transfer residue, not a user's file, so it does not depend on the automatic cleanup setting.
 */
async function removeAbandonedPartials(port: AttachmentMaintenancePort, missing: string[], signal?: AbortSignal) {
  const wanted = new Set(missing.map((key) => key.slice(0, 64)));
  for (const hash of await port.idlePartials()) {
    signal?.throwIfAborted();
    if (wanted.has(hash)) continue;
    // One in use stays for the next day's observation.
    await port.removeIdlePartial(hash).catch(() => undefined);
  }
}

/** Reads references fresh: a file that just lost its last topic has no observed days yet but is still unreferenced. */
async function unreferencedFiles(port: AttachmentMaintenancePort, state: AttachmentObservationState, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const snapshot = await port.references();
  if (snapshot === null) return null;
  const references = new Set(snapshot.storageKeys);
  const files = (await port.inventory(false)).filter((file) => !references.has(file.storageKey))
    .map((file) => ({ ...file, observedDays: state.counts[file.storageKey] ?? 0 }));
  return { files, revision: snapshot.revision };
}

/**
 * Deletes the given files that are still unreferenced when references are read again now; a file a topic started
 * using meanwhile is kept and reported, never deleted. Moving the batch aside happens under one revision check, so
 * no reference can appear between the check and the move; removal runs after it, because removing may read
 * references or wait for a file in use. A file that cannot be removed now stays aside and is returned to the
 * attachment folder by the next maintenance run.
 */
async function deleteUnreferenced(port: AttachmentMaintenancePort, state: AttachmentObservationState, keys: string[],
  signal?: AbortSignal): Promise<AttachmentDeleteResult> {
  if (keys.length > ATTACHMENT_DELETE_BATCH) throw new Error('attachment_delete_batch_too_large');
  const found = await unreferencedFiles(port, state, signal);
  if (!found) throw new Error('attachment_scan_incomplete');
  const unused = new Set(found.files.map((file) => file.storageKey));
  const chosen = keys.filter((key) => unused.has(key));
  const kept = keys.filter((key) => !unused.has(key));
  if (!chosen.length) return { deleted: [], kept };
  signal?.throwIfAborted();
  await port.withStableRevision(found.revision, async () => {
    if (await port.generation() !== state.databaseGeneration) throw new Error('attachment_scan_database_replaced');
    for (const key of chosen) {
      signal?.throwIfAborted();
      await port.move(key, true);
    }
  });
  const deleted: string[] = [];
  for (const key of chosen) {
    if (signal?.aborted) { kept.push(key); continue; }
    try {
      await port.removeTrash(key);
      deleted.push(key);
      delete state.counts[key];
    } catch {
      kept.push(key);
    }
  }
  await port.writeState(state);
  signal?.throwIfAborted();
  return { deleted, kept };
}

async function status(port: AttachmentMaintenancePort, state: AttachmentObservationState): Promise<AttachmentMaintenanceStatus> {
  const files = await port.inventory(false);
  return { automatic: state.automatic, observationThreshold: state.observationThreshold,
    usedBytes: files.reduce((sum, file) => sum + file.sizeBytes, 0),
    eligibleBytes: files.filter((file) => (state.counts[file.storageKey] ?? 0) >= state.observationThreshold)
      .reduce((sum, file) => sum + file.sizeBytes, 0),
    lastObservationDay: state.lastObservationDay };
}

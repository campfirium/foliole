import type {
  AttachmentFileEntry, AttachmentMaintenanceRequest, AttachmentMaintenanceStatus, AttachmentObservationState,
  AttachmentMaintenanceResult, AttachmentObservationRequest, AttachmentObservationResult, AttachmentStatusRequest
} from '../../platform/attachmentMaintenanceContract.js';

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
}

export function maintainAttachments(port: AttachmentMaintenancePort, request: AttachmentObservationRequest,
  day: string, signal?: AbortSignal): Promise<AttachmentObservationResult>;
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
  if (request.action === 'configure') {
    const threshold = request.settings.observationThreshold;
    if (!Number.isSafeInteger(threshold) || threshold < 1 || typeof request.settings.automatic !== 'boolean') {
      throw new Error('attachment_maintenance_settings_invalid');
    }
    Object.assign(state, request.settings);
    await port.writeState(state);
  }
  if (request.action === 'restore') {
    for (const key of request.storageKeys) { signal?.throwIfAborted(); await port.move(key, false); delete state.counts[key]; }
    await port.writeState(state);
  }
  if (request.action === 'empty-trash') {
    for (const file of await port.inventory(true)) { signal?.throwIfAborted(); await port.removeTrash(file.storageKey); }
  }
  if (request.action === 'remove-trash-files') {
    const trashed = new Set((await port.inventory(true)).map((file) => file.storageKey));
    for (const key of request.storageKeys.filter((entry) => trashed.has(entry))) { signal?.throwIfAborted(); await port.removeTrash(key); }
  }
  if (request.action === 'unreferenced') {
    const found = await unreferencedFiles(port, state, signal);
    return { ...await status(port, state), ...(found ? { unreferenced: found.files } : {}) };
  }
  if (request.action === 'trash-files') {
    await trashChosenFiles(port, state, request.storageKeys, signal);
  }
  if (request.action === 'observe') {
    return { observationComplete: await observeAndClean(port, state, 'observe', day, signal) };
  }
  if (request.action === 'clean') {
    const complete = await observeAndClean(port, state, 'clean', day, signal);
    return { ...await status(port, state), observationComplete: complete };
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

async function observeAndClean(port: AttachmentMaintenancePort, state: AttachmentObservationState,
  action: 'observe' | 'clean', day: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const snapshot = await port.references();
  if (snapshot === null) return false;
  const files = await port.inventory(false);
  const references = new Set(snapshot.storageKeys);
  const present = new Set(files.map((file) => file.storageKey));
  const missing = snapshot.storageKeys.filter((key) => !present.has(key));
  const increment = action === 'observe' && state.lastObservationDay !== day;
  const counts: Record<string, number> = {};
  for (const file of files) {
    counts[file.storageKey] = references.has(file.storageKey) ? 0 : (state.counts[file.storageKey] ?? 0) + Number(increment);
  }
  signal?.throwIfAborted();
  state.counts = counts;
  if (increment) state.lastObservationDay = day;
  await port.recordObservation(snapshot.revision, state, missing);
  if (action === 'clean' || (increment && state.automatic)) {
    for (const file of files.filter((entry) => counts[entry.storageKey]! >= state.observationThreshold)) {
      signal?.throwIfAborted();
      await port.withStableRevision(snapshot.revision, async () => {
        if (await port.generation() !== state.databaseGeneration) throw new Error('attachment_scan_database_replaced');
        await port.move(file.storageKey, true);
      });
      delete state.counts[file.storageKey];
      await port.writeState(state);
    }
  }
  return true;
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
 * Moves only chosen files that are still unreferenced and past the observation threshold; each move rechecks that
 * the library has not changed since the references were read.
 */
async function trashChosenFiles(port: AttachmentMaintenancePort, state: AttachmentObservationState, keys: string[], signal?: AbortSignal) {
  const found = await unreferencedFiles(port, state, signal);
  if (!found) return;
  const chosen = new Set(keys);
  for (const file of found.files.filter((entry) => chosen.has(entry.storageKey) && entry.observedDays >= state.observationThreshold)) {
    signal?.throwIfAborted();
    await port.withStableRevision(found.revision, async () => {
      if (await port.generation() !== state.databaseGeneration) throw new Error('attachment_scan_database_replaced');
      await port.move(file.storageKey, true);
    });
    delete state.counts[file.storageKey];
    await port.writeState(state);
  }
}

async function status(port: AttachmentMaintenancePort, state: AttachmentObservationState): Promise<AttachmentMaintenanceStatus> {
  const [files, trash] = await Promise.all([port.inventory(false), port.inventory(true)]);
  return { automatic: state.automatic, observationThreshold: state.observationThreshold,
    usedBytes: [...files, ...trash].reduce((sum, file) => sum + file.sizeBytes, 0),
    eligibleBytes: files.filter((file) => (state.counts[file.storageKey] ?? 0) >= state.observationThreshold)
      .reduce((sum, file) => sum + file.sizeBytes, 0),
    trashBytes: trash.reduce((sum, file) => sum + file.sizeBytes, 0), trash,
    lastObservationDay: state.lastObservationDay };
}

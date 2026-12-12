import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

import type {
  NativeExtraBackupProblem,
  NativeExtraBackupStatus
} from '../../lib/platform/nativeBackupContract.js';
import { resolveAppPaths } from '../ipc/paths.js';

/**
 * Device-local record of the extra backup location: kept in a plain file next to the
 * library, never in the library itself, so writing it can neither sync nor trigger a backup.
 */
interface StoredEntry {
  lastSuccessAt: string | null;
  pending: { fileName: string; recordedAt: string; sourcePath: string; sourceUpdatedAt: string } | null;
  problem: NativeExtraBackupProblem | null;
}

interface StoredState {
  entries: Record<string, StoredEntry>;
  version: 1;
}

const STATE_FILE_NAME = 'extra-backup-state.json';

export function extraBackupStateKey(databasePath: string, extraBackupDir: string) {
  return `${path.resolve(databasePath)}\n${path.resolve(extraBackupDir)}`;
}

function stateFilePath() {
  return path.join(resolveAppPaths().app_data_dir, STATE_FILE_NAME);
}

async function readState(): Promise<StoredState> {
  try {
    const parsed = JSON.parse(await fs.readFile(stateFilePath(), 'utf8')) as Partial<StoredState>;
    if (parsed.version === 1 && parsed.entries && typeof parsed.entries === 'object') {
      return { entries: parsed.entries, version: 1 };
    }
  } catch {
    // Missing or unreadable state means "not confirmed", never a copy failure.
  }
  return { entries: {}, version: 1 };
}

async function writeState(state: StoredState) {
  const filePath = stateFilePath();
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  try {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(tempPath, JSON.stringify(state));
    await fs.rename(tempPath, filePath);
  } catch (error) {
    await fs.rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

export async function readExtraBackupEntry(key: string): Promise<StoredEntry> {
  const entry = (await readState()).entries[key];
  return {
    lastSuccessAt: entry?.lastSuccessAt ?? null,
    pending: entry?.pending ?? null,
    problem: entry?.problem ?? null
  };
}

/** Returns false when the state could not be written; callers keep the primary backup regardless. */
export async function updateExtraBackupEntry(
  key: string,
  update: (entry: StoredEntry) => StoredEntry
): Promise<boolean> {
  try {
    const state = await readState();
    const current = state.entries[key] ?? { lastSuccessAt: null, pending: null, problem: null };
    const entries: Record<string, StoredEntry> = { ...state.entries, [key]: update(current) };
    // Locations that are no longer configured only keep their last success time.
    await writeState({ entries, version: 1 });
    return true;
  } catch (error) {
    console.warn('[backup] could not record the extra backup state', error);
    return false;
  }
}

export async function loadExtraBackupStatus(
  databasePath: string,
  extraBackupDir: string
): Promise<NativeExtraBackupStatus> {
  if (!extraBackupDir) return { configured: false, lastSuccessAt: null, pending: false, problem: null };
  const entry = await readExtraBackupEntry(extraBackupStateKey(databasePath, extraBackupDir));
  return {
    configured: true,
    lastSuccessAt: entry.lastSuccessAt,
    pending: entry.pending !== null,
    problem: entry.problem
  };
}

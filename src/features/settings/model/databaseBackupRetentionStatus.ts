import {
  hasSettingsRuntimeRepository,
  loadBackupRetentionStatusFromRuntime,
  type RuntimeBackupRetentionStatus
} from '../../../shared/platform/settingsRuntimeRepository';

export type DatabaseBackupRetentionStatus = RuntimeBackupRetentionStatus;

export const EMPTY_EXTRA_COPY_STATUS: DatabaseBackupRetentionStatus['extraCopy'] = {
  configured: false,
  lastSuccessAt: null,
  pending: false,
  problem: null
};

const EMPTY_RETENTION_STATUS: DatabaseBackupRetentionStatus = {
  extraCopy: EMPTY_EXTRA_COPY_STATUS,
  counts: { hourly: 0, daily: 0, weekly: 0, monthly: 0 },
  lastCleanup: null,
  safetyCount: 0,
  totalSizeBytes: 0
};

const EXTRA_COPY_PROBLEMS = new Set([
  'unavailable', 'permission', 'no_space', 'same_directory', 'source_missing',
  'cleanup_failed', 'state_unconfirmed', 'failed'
]);

export function readExtraCopyProblem(value: unknown) {
  return typeof value === 'string' && EXTRA_COPY_PROBLEMS.has(value)
    ? value as NonNullable<DatabaseBackupRetentionStatus['extraCopy']['problem']>
    : null;
}

export function normalizeExtraCopyStatus(value: unknown): DatabaseBackupRetentionStatus['extraCopy'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return EMPTY_EXTRA_COPY_STATUS;
  const payload = value as Record<string, unknown>;
  const problem = readExtraCopyProblem(payload.problem);
  return {
    configured: payload.configured === true,
    lastSuccessAt: typeof payload.lastSuccessAt === 'string' ? payload.lastSuccessAt : null,
    pending: payload.pending === true,
    problem
  };
}

function readNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export async function loadBackupRetentionStatus(): Promise<DatabaseBackupRetentionStatus> {
  if (!hasSettingsRuntimeRepository()) return EMPTY_RETENTION_STATUS;
  try {
    const value = await loadBackupRetentionStatusFromRuntime();
    if (!value || typeof value !== 'object' || Array.isArray(value)) return EMPTY_RETENTION_STATUS;
    const payload = value as Record<string, unknown>;
    const counts = payload.counts as Record<string, unknown> | undefined;
    const cleanup = payload.lastCleanup as Record<string, unknown> | null | undefined;
    const readCount = (key: string) => Math.max(0, readNumber(counts?.[key]) ?? 0);
    return {
      extraCopy: normalizeExtraCopyStatus(payload.extraCopy),
      counts: {
        hourly: readCount('hourly'),
        daily: readCount('daily'),
        weekly: readCount('weekly'),
        monthly: readCount('monthly')
      },
      lastCleanup: cleanup ? {
        failedCount: Math.max(0, readNumber(cleanup.failedCount) ?? 0),
        movedToTrashCount: Math.max(0, readNumber(cleanup.movedToTrashCount) ?? 0),
        remainingBytesOverLimit: Math.max(0, readNumber(cleanup.remainingBytesOverLimit) ?? 0)
      } : null,
      safetyCount: Math.max(0, readNumber(payload.safetyCount) ?? 0),
      totalSizeBytes: Math.max(0, readNumber(payload.totalSizeBytes) ?? 0)
    };
  } catch {
    return EMPTY_RETENTION_STATUS;
  }
}

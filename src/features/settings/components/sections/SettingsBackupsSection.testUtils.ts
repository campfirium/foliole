import type { NativeBackupSettings } from '../../../../../lib/platform/nativeUtilityContract';
import type { DatabaseBackupEntry } from '../../model/databaseBackups';

export const defaultSettings: NativeBackupSettings = {
  schema_version: 3,
  defaults_version: 2,
  overridden_fields: [],
  daily_max_count: 5,
  hourly_max_count: 8,
  monthly_max_count: 0,
  weekly_max_count: 1,
  backup_dir: '/app/Backups',
  extra_backup_dir: '',
  extra_backup_max_count: 10,
  retention_priority: ['daily', 'hourly', 'weekly', 'monthly'],
  safety_max_count: 2,
  total_size_limit_bytes: 2 * 1024 * 1024 * 1024,
  updated_at: '2026-04-02T10:00:00.000Z'
};

export const defaultRetentionStatus = {
  extraCopy: { configured: false, lastSuccessAt: null, pending: false, problem: null },
  counts: { hourly: 1, daily: 0, weekly: 0, monthly: 0 },
  lastCleanup: null,
  safetyCount: 0,
  totalSizeBytes: 6 * 1024 * 1024
};

export const defaultBackups = [
  backupEntry('auto-daily-2026-04-02_08-00-00-000.db', '2026-04-02T08:00:00.000Z', {
    autoFrequency: 'daily',
    kind: 'automatic',
    sizeBytes: 6 * 1024 * 1024
  })
];

export function backupEntry(
  fileName: string,
  updatedAt: string,
  overrides: Partial<DatabaseBackupEntry> = {}
): DatabaseBackupEntry {
  return {
    autoFrequency: null,
    fileName,
    filePath: `/app/Backups/${fileName}`,
    kind: 'manual',
    snapshotReason: null,
    sizeBytes: 5 * 1024 * 1024,
    updatedAt,
    ...overrides
  };
}

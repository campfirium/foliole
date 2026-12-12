export type NativeBackupRetentionTier = 'hourly' | 'daily' | 'weekly' | 'monthly';

export type NativeBackupSettingOverride =
  | NativeBackupRetentionTier
  | 'backup_dir'
  | 'extra_backup_dir'
  | 'extra_backup_max_count'
  | 'retention_priority'
  | 'safety_max_count'
  | 'total_size_limit_bytes';

export interface NativeBackupSettings {
  schema_version: 3;
  defaults_version: 2;
  daily_max_count: number;
  hourly_max_count: number;
  monthly_max_count: number;
  weekly_max_count: number;
  backup_dir: string;
  extra_backup_dir: string;
  extra_backup_max_count: number;
  retention_priority: NativeBackupRetentionTier[];
  safety_max_count: number;
  total_size_limit_bytes: number;
  overridden_fields: NativeBackupSettingOverride[];
  updated_at: string;
}

export interface NativeBackupCleanupStatus {
  failedCount: number;
  movedToTrashCount: number;
  remainingBytesOverLimit: number;
}

export type NativeExtraBackupProblem =
  | 'unavailable'
  | 'permission'
  | 'no_space'
  | 'name_conflict'
  | 'same_directory'
  | 'source_missing'
  | 'cleanup_failed'
  | 'state_unconfirmed'
  | 'failed';

export interface NativeExtraBackupStatus {
  configured: boolean;
  lastSuccessAt: string | null;
  pending: boolean;
  problem: NativeExtraBackupProblem | null;
}

export interface NativeBackupRetentionStatus {
  extraCopy: NativeExtraBackupStatus;
  counts: Record<NativeBackupRetentionTier, number>;
  lastCleanup: NativeBackupCleanupStatus | null;
  safetyCount: number;
  totalSizeBytes: number;
}

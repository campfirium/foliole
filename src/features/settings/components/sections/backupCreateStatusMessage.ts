import type { Translate } from '../../../../shared/localization/LocalizationProvider';
import type { DatabaseBackupActionResult } from '../../model/databaseBackups';

type CreatedBackup = Extract<DatabaseBackupActionResult, { ok: true }>['value'];
type FailureReason = 'permission' | 'no_space' | 'unavailable' | 'invalid_location' | 'unknown';

const FAILURE_PATTERNS: ReadonlyArray<readonly [RegExp, FailureReason, string?]> = [
  [/\b(EACCES|EPERM|EROFS):/u, 'permission'],
  [/\b(ENOSPC|EDQUOT):/u, 'no_space'],
  [/database or disk is full|requires \d+ bytes but only/u, 'no_space', 'disk_full'],
  [/\b(ENOENT|ENOTDIR|EIO|ENXIO|ENODEV|EHOSTUNREACH|ENETUNREACH|EEXIST):/u, 'unavailable'],
  [/unable to open database file/u, 'unavailable', 'database_unopenable'],
  [/location is not valid on this device/u, 'invalid_location', 'invalid_location']
];

// The raw error may carry local paths, so only a known reason and a code from this list reach the screen.
function classifyFailure(errorMessage: string) {
  for (const [pattern, reason, fixedCode] of FAILURE_PATTERNS) {
    const match = pattern.exec(errorMessage);
    if (match) return { reason, code: fixedCode ?? match[1]! };
  }
  return { reason: 'unknown' as const, code: null };
}

function describeFailure(reason: FailureReason, t: Translate) {
  if (reason === 'invalid_location') return t('settings.backups.create.reason.invalidLocation');
  if (reason === 'unknown') return t('settings.backups.create.reason.unknown');
  return t(`settings.backups.extra.problem.${reason}`);
}

export function describeBackupCreateFailure(errorMessage: string, t: Translate) {
  const { reason, code } = classifyFailure(errorMessage);
  return t('settings.backups.create.result.failed', {
    code: code ?? 'backup_failed',
    reason: describeFailure(reason, t)
  });
}

export function describeBackupRuntimeUnavailable(t: Translate) {
  return t('settings.backups.create.result.failed', {
    code: 'runtime_unavailable',
    reason: t('settings.backups.desktopRequired.description')
  });
}

function describeExtraCopy(extra: CreatedBackup['extraBackup'], t: Translate) {
  if (extra.status === 'failed') {
    const problem = extra.reason ?? 'failed';
    return t('settings.backups.create.result.extraFailed', {
      code: classifyFailure(extra.errorMessage).code ?? problem,
      reason: t(`settings.backups.extra.problem.${problem}`)
    });
  }
  if (extra.status === 'skipped_same_directory') {
    return t('settings.backups.create.result.extraSkipped', { reason: t('settings.backups.extra.problem.same_directory') });
  }
  if (extra.status !== 'copied') return '';
  return extra.reason
    ? t(`settings.backups.extra.problem.${extra.reason}`)
    : t('settings.backups.create.result.extraCopied');
}

function describeSidecarCleanup(cleanup: CreatedBackup['sidecarCleanup'] | undefined, t: Translate) {
  if (cleanup && cleanup.deletedCount > 0) {
    return t('settings.backups.create.result.cleanupRemoved', {
      bytes: cleanup.releasedBytes,
      count: cleanup.deletedCount
    });
  }
  if (cleanup && cleanup.failedCount > 0) {
    return t('settings.backups.create.result.cleanupFailed', { count: cleanup.failedCount });
  }
  return '';
}

function joinSentences(sentences: string[]) {
  return sentences.filter(Boolean).reduce((text, next) => `${text}${/[。！？]$/u.test(text) ? '' : ' '}${next}`);
}

export function describeCreatedBackup(backup: CreatedBackup, backupName: string, t: Translate) {
  return joinSentences([
    t('settings.backups.create.result.created', { name: backupName }),
    describeExtraCopy(backup.extraBackup, t),
    describeSidecarCleanup(backup.sidecarCleanup, t)
  ]);
}

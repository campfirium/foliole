export const EN_BACKUP_EXTRA_STATUS_TRANSLATIONS = {
  'settings.backups.extra.status.title': 'Last confirmed copy',
  'settings.backups.extra.status.confirmed': '{time}. Only the newest backup is caught up; versions made while the location was unavailable are not copied.',
  'settings.backups.extra.status.unconfirmed': 'Not confirmed yet. Foliole has no record of a copy reaching this location.',
  'settings.backups.extra.status.pending': 'A newer backup is waiting to be copied.',
  'settings.backups.extra.status.retry': 'Retry now',
  'settings.backups.extra.status.retrying': 'Copying…',
  'settings.backups.extra.problem.unavailable': 'The location could not be reached. Check that the folder or drive is available.',
  'settings.backups.extra.problem.permission': 'Foliole is not allowed to write to this location.',
  'settings.backups.extra.problem.no_space': 'There is not enough free space at this location.',
  'settings.backups.extra.problem.name_conflict': 'A file you added with the same name is protected, so the copy was not written.',
  'settings.backups.extra.problem.same_directory': 'This is the same folder as the main backups, so nothing is copied.',
  'settings.backups.extra.problem.source_missing': 'The backup waiting to be copied was removed. The next backup will be copied.',
  'settings.backups.extra.problem.cleanup_failed': 'The copy was written, but old copies in this location could not be tidied.',
  'settings.backups.extra.problem.state_unconfirmed': 'The copy could not be confirmed on this device.',
  'settings.backups.extra.problem.failed': 'The copy did not finish.'
} as const;

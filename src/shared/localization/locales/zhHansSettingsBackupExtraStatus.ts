import type { TranslationKey } from '../translations';

export const ZH_HANS_BACKUP_EXTRA_STATUS_TRANSLATIONS: Partial<Record<TranslationKey, string>> = {
  'settings.backups.extra.status.title': '上次确认的副本',
  'settings.backups.extra.status.confirmed': '{time}。只补最新的一份备份；该位置不可用期间产生的中间版本不会补拷。',
  'settings.backups.extra.status.unconfirmed': '尚未确认。Foliole 没有副本已到达此位置的记录。',
  'settings.backups.extra.status.pending': '有一份较新的备份等待复制。',
  'settings.backups.extra.status.retry': '立即重试',
  'settings.backups.extra.status.retrying': '正在复制…',
  'settings.backups.extra.problem.unavailable': '无法访问该位置，请检查文件夹或磁盘是否可用。',
  'settings.backups.extra.problem.permission': 'Foliole 没有写入该位置的权限。',
  'settings.backups.extra.problem.no_space': '该位置可用空间不足。',
  'settings.backups.extra.problem.name_conflict': '位置里有同名的外来文件，受保护而未覆盖，副本没有写入。',
  'settings.backups.extra.problem.same_directory': '此文件夹与主备份相同，不会重复复制。',
  'settings.backups.extra.problem.source_missing': '等待复制的备份已被清理，下一份备份会正常复制。',
  'settings.backups.extra.problem.cleanup_failed': '副本已写入，但该位置的旧副本没能整理。',
  'settings.backups.extra.problem.state_unconfirmed': '这台设备无法确认副本是否完成。',
  'settings.backups.extra.problem.failed': '副本没有复制完成。'
};

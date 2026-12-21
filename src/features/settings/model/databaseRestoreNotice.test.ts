import { beforeAll, expect, it } from 'vitest';

import { preloadTranslationCatalog, translate } from '../../../shared/localization/translations';

import { localizeDatabaseRestoreFailure } from './databaseRestoreNotice';

beforeAll(async () => {
  await preloadTranslationCatalog('en');
  await preloadTranslationCatalog('zh-Hans');
});

it('explains a known failure in Chinese and retains the original code', () => {
  const result = localizeDatabaseRestoreFailure(
    'The selected backup was not restored. Your current library is unchanged.\nReason: delivery_authorization_ambiguous:Phone',
    (key, params) => translate('zh-Hans', key, params)
  );
  expect(result).toContain('当前资料库保持原状');
  expect(result).toContain('原因：同步授权记录无法明确对应到设备。');
  expect(result).toContain('delivery_authorization_ambiguous:Phone');
});

it('keeps both original and rollback errors without claiming the library is unchanged', () => {
  const result = localizeDatabaseRestoreFailure(
    'The selected backup was not restored, and Foliole could not reopen the current library.\nReason: SQLITE_CORRUPT\nRollback: EACCES',
    (key, params) => translate('en', key, params)
  );
  expect(result).toContain('could not reopen the current library');
  expect(result).toContain('Reason: SQLITE_CORRUPT');
  expect(result).toContain('Rollback error: EACCES');
  expect(result).not.toContain('unchanged');
});

it('tells the user to update Foliole when the backup comes from a newer version', () => {
  const message = 'The selected backup was not restored. Your current library is unchanged.\n' +
    'Reason: database schema version 220 is newer than supported';
  const en = localizeDatabaseRestoreFailure(message, (key, params) => translate('en', key, params));
  expect(en).toContain('Your current library is unchanged.');
  expect(en).toContain('Update Foliole on this computer, then restore the backup again.');
  expect(en).toContain('database schema version 220 is newer than supported');
  const zh = localizeDatabaseRestoreFailure(message, (key, params) => translate('zh-Hans', key, params));
  expect(zh).toContain('这份备份来自更新版本的 Foliole');
});

import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../model/databaseBackupSettings', () => ({
  loadDatabaseBackupSettings: vi.fn(),
  saveDatabaseBackupSettings: vi.fn()
}));

vi.mock('../../model/databaseBackups', () => ({
  areDatabaseBackupActionsAvailable: vi.fn(() => true),
  createDatabaseBackup: vi.fn(),
  listDatabaseBackups: vi.fn(),
  loadBackupRetentionStatus: vi.fn(),
  loadSourceDispositionSummary: vi.fn(),
  retryExtraBackupCopy: vi.fn()
}));

import { setStoredAppLanguagePreference } from '../../../../shared/localization/appLanguage';
import { renderWithLocalization } from '../../../../shared/localization/testLocalization';
import {
  createDatabaseBackup,
  listDatabaseBackups,
  loadBackupRetentionStatus,
  loadSourceDispositionSummary,
  type DatabaseBackupActionResult
} from '../../model/databaseBackups';
import { loadDatabaseBackupSettings } from '../../model/databaseBackupSettings';

import { SettingsBackupsSection } from './SettingsBackupsSection';
import { defaultBackups, defaultRetentionStatus, defaultSettings } from './SettingsBackupsSection.testUtils';

type CreatedBackup = Extract<DatabaseBackupActionResult, { ok: true }>['value'];

const NAME = 'manual-2026-04-02_09-00-00-000.db';

function created(overrides: Partial<CreatedBackup> = {}): DatabaseBackupActionResult {
  return {
    ok: true,
    value: {
      destinationPath: `/Users/someone/Backups/${NAME}`,
      extraBackup: { destinationPath: null, errorMessage: null, status: 'disabled' },
      remainingPages: 0,
      sidecarCleanup: { deletedCount: 0, failedCount: 0, releasedBytes: 0 },
      sourcePath: '/Users/someone/Data/foliole.db',
      totalPages: 12,
      ...overrides
    }
  };
}

async function createInChinese(result: DatabaseBackupActionResult) {
  vi.mocked(createDatabaseBackup).mockResolvedValue(result);
  renderWithLocalization(<SettingsBackupsSection />);
  fireEvent.click(await screen.findByRole('button', { name: '创建备份' }));
}

beforeEach(() => {
  vi.clearAllMocks();
  setStoredAppLanguagePreference('zh-Hans');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(loadDatabaseBackupSettings).mockResolvedValue(defaultSettings);
  vi.mocked(listDatabaseBackups).mockResolvedValue(defaultBackups);
  vi.mocked(loadBackupRetentionStatus).mockResolvedValue(defaultRetentionStatus);
  vi.mocked(loadSourceDispositionSummary).mockResolvedValue({ recordCount: 0, sizeBytes: 0 });
});

afterEach(() => {
  setStoredAppLanguagePreference('system');
  vi.restoreAllMocks();
});

it('reports success, the extra copy and cleanup in the interface language', async () => {
  await createInChinese(created({
    extraBackup: { destinationPath: `/Volumes/Cloud/${NAME}`, errorMessage: null, status: 'copied' },
    sidecarCleanup: { deletedCount: 2, failedCount: 0, releasedBytes: 2048 }
  }));

  expect(await screen.findByText(
    `备份已创建：${NAME}。额外副本已创建。已清理 2 个遗留数据库文件（释放 2048 字节）。`
  )).toBeInTheDocument();
  expect(listDatabaseBackups).toHaveBeenCalledTimes(2);
});

it('explains a failed main backup without the raw error or path', async () => {
  await createInChinese({ ok: false, errorMessage: "EACCES: permission denied, open '/Users/someone/Backups/x.db'" });

  expect(await screen.findByText(
    '创建备份失败。Foliole 没有写入该位置的权限。（错误码：EACCES）'
  )).toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/permission denied|someone/u);
});

it('uses a generic safe code for an unrecognized failure', async () => {
  await createInChinese({ ok: false, errorMessage: 'unexpected failure at /Users/someone/Data/foliole.db' });

  expect(await screen.findByText(/未能识别原因.*（错误码：backup_failed）/u)).toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/unexpected failure|someone/u);
});

it('keeps the main backup successful when the extra copy fails', async () => {
  await createInChinese(created({
    extraBackup: {
      destinationPath: null,
      errorMessage: "ENOSPC: no space left on device, copyfile '/Users/someone/Backups' -> '/Volumes/Cloud'",
      reason: 'no_space',
      status: 'failed'
    }
  }));

  expect(await screen.findByText(
    `备份已创建：${NAME}。额外副本复制失败。该位置可用空间不足。（错误码：ENOSPC）`
  )).toBeInTheDocument();
  expect(listDatabaseBackups).toHaveBeenCalledTimes(2);
  expect(document.body.textContent).not.toMatch(/no space left|someone|Volumes\/Cloud\/manual/u);
});

it('says why the extra copy was skipped', async () => {
  await createInChinese(created({
    extraBackup: {
      destinationPath: null,
      errorMessage: 'Extra backup location matches the main backup location.',
      status: 'skipped_same_directory'
    }
  }));

  expect(await screen.findByText(
    `备份已创建：${NAME}。额外副本已跳过。此文件夹与主备份相同，不会重复复制。`
  )).toBeInTheDocument();
});

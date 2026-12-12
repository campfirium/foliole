import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../../../shared/platform/folderSelectionRuntimeRepository', () => ({
  selectRuntimeFolder: vi.fn()
}));

vi.mock('../../model/databaseBackupSettings', () => ({
  loadDatabaseBackupSettings: vi.fn(),
  saveDatabaseBackupSettings: vi.fn()
}));

vi.mock('../../model/databaseBackups', () => ({
  areDatabaseBackupActionsAvailable: vi.fn(),
  createDatabaseBackup: vi.fn(),
  exportSourceDispositions: vi.fn(),
  importSourceDispositions: vi.fn(),
  listDatabaseBackups: vi.fn(),
  loadBackupRetentionStatus: vi.fn(),
  loadSourceDispositionSummary: vi.fn(),
  restoreDatabaseBackup: vi.fn(),
  retryExtraBackupCopy: vi.fn()
}));

import { renderWithLocalization } from '../../../../shared/localization/testLocalization';
import { selectRuntimeFolder } from '../../../../shared/platform/folderSelectionRuntimeRepository';
import {
  areDatabaseBackupActionsAvailable,
  createDatabaseBackup,
  exportSourceDispositions,
  importSourceDispositions,
  listDatabaseBackups,
  loadBackupRetentionStatus,
  loadSourceDispositionSummary,
  restoreDatabaseBackup,
  retryExtraBackupCopy
} from '../../model/databaseBackups';
import {
  loadDatabaseBackupSettings,
  saveDatabaseBackupSettings
} from '../../model/databaseBackupSettings';

import { SettingsBackupsSection } from './SettingsBackupsSection';
import { defaultBackups, defaultRetentionStatus, defaultSettings } from './SettingsBackupsSection.testUtils';

beforeEach(() => {
  vi.mocked(selectRuntimeFolder).mockReset();
  vi.mocked(loadDatabaseBackupSettings).mockReset();
  vi.mocked(saveDatabaseBackupSettings).mockReset();
  vi.mocked(areDatabaseBackupActionsAvailable).mockReset();
  vi.mocked(createDatabaseBackup).mockReset();
  vi.mocked(exportSourceDispositions).mockReset();
  vi.mocked(importSourceDispositions).mockReset();
  vi.mocked(listDatabaseBackups).mockReset();
  vi.mocked(loadBackupRetentionStatus).mockReset();
  vi.mocked(loadSourceDispositionSummary).mockReset();
  vi.mocked(restoreDatabaseBackup).mockReset();
  vi.mocked(areDatabaseBackupActionsAvailable).mockReturnValue(true);
  vi.mocked(loadDatabaseBackupSettings).mockResolvedValue(defaultSettings);
  vi.mocked(saveDatabaseBackupSettings).mockResolvedValue(defaultSettings);
  vi.mocked(listDatabaseBackups).mockResolvedValue(defaultBackups);
  vi.mocked(loadBackupRetentionStatus).mockResolvedValue(defaultRetentionStatus);
  vi.mocked(exportSourceDispositions).mockResolvedValue({ ok: true, value: { entryCount: 2, path: '/out/handling.txt', status: 'saved' } });
  vi.mocked(importSourceDispositions).mockResolvedValue({ ok: true, value: { appliedDeletedCount: 1, appliedDismissedCount: 1, importedCount: 2, status: 'imported', summary: { recordCount: 2, sizeBytes: 1536 } } });
  vi.mocked(loadSourceDispositionSummary).mockResolvedValue({ recordCount: 2, sizeBytes: 1536 });
  vi.mocked(createDatabaseBackup).mockResolvedValue({
    ok: true,
    value: {
      destinationPath: '/app/Backups/manual-2026-04-02_09-00-00-000.db',
      extraBackup: { destinationPath: null, errorMessage: null, status: 'disabled' },
      remainingPages: 0,
      sidecarCleanup: { deletedCount: 0, failedCount: 0, releasedBytes: 0 },
      sourcePath: '/app/Data/foliole.db',
      totalPages: 12
    }
  });
  vi.mocked(restoreDatabaseBackup).mockResolvedValue({
    ok: true,
    value: {
      remainingPages: 0,
      sourcePath: '/app/Backups/auto-daily-2026-04-02_08-00-00-000.db',
      targetPath: '/app/Data/foliole.db',
      totalPages: 12
    }
  });
});


const extraSettings = { ...defaultSettings, extra_backup_dir: '/Volumes/Cloud/Foliole' };
const noProblem = { configured: true, lastSuccessAt: null, pending: false, problem: null } as const;

it('shows an unconfirmed extra location without offering a retry', async () => {
  vi.mocked(loadDatabaseBackupSettings).mockResolvedValue(extraSettings);
  vi.mocked(loadBackupRetentionStatus).mockResolvedValue({ ...defaultRetentionStatus, extraCopy: noProblem });
  renderWithLocalization(<SettingsBackupsSection />);

  expect(await screen.findByText(/Not confirmed yet/u)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Retry now' })).not.toBeInTheDocument();
});

it('names the safe reason and retries a pending extra copy', async () => {
  vi.mocked(loadDatabaseBackupSettings).mockResolvedValue(extraSettings);
  vi.mocked(loadBackupRetentionStatus)
    .mockResolvedValueOnce({ ...defaultRetentionStatus, extraCopy: { ...noProblem, pending: true, problem: 'unavailable' } })
    .mockResolvedValue({ ...defaultRetentionStatus, extraCopy: { ...noProblem, lastSuccessAt: '2026-04-02T10:15:00.000Z' } });
  vi.mocked(retryExtraBackupCopy).mockResolvedValue({ ...noProblem, lastSuccessAt: '2026-04-02T10:15:00.000Z' });
  renderWithLocalization(<SettingsBackupsSection />);

  expect(await screen.findByText(/could not be reached/u)).toBeInTheDocument();
  expect(screen.getByText('A newer backup is waiting to be copied.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry now' }));

  await waitFor(() => expect(retryExtraBackupCopy).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry now' })).not.toBeInTheDocument());
  expect(screen.queryByText(/could not be reached/u)).not.toBeInTheDocument();
  expect(screen.queryByText(/Not confirmed yet/u)).not.toBeInTheDocument();
});

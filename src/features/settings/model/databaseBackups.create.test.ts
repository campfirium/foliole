import { expect, it, vi } from 'vitest';

vi.mock('../../../shared/platform/settingsRuntimeRepository', () => ({
  createDatabaseBackupInRuntime: vi.fn(),
  hasSettingsRuntimeRepository: () => true
}));

import { createDatabaseBackupInRuntime } from '../../../shared/platform/settingsRuntimeRepository';

import { createDatabaseBackup } from './databaseBackups';

it('keeps the safe extra copy reason reported by the desktop runtime', async () => {
  vi.mocked(createDatabaseBackupInRuntime).mockResolvedValue({
    destinationPath: '/app/Backups/manual.db',
    extraBackup: { destinationPath: null, errorMessage: 'no space', reason: 'no_space', status: 'failed' },
    remainingPages: 0,
    sourcePath: '/app/Data/foliole.db',
    totalPages: 1
  });

  await expect(createDatabaseBackup()).resolves.toMatchObject({
    ok: true,
    value: { extraBackup: { reason: 'no_space', status: 'failed' } }
  });
});

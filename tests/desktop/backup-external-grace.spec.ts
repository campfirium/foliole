import { copyFile, mkdir, utimes } from 'node:fs/promises';
import path from 'node:path';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell, openBackupsSection } from './harness/settings';

test('keeps an old backup copied into the backup folder through the next cleanup', async ({
  desktopSession, desktopWindow
}) => {
  await expectWorkspaceShell(desktopWindow);
  const libraryHome = desktopSession.launchOptions.env.FOLIOLE_LIBRARY_HOME;
  if (!libraryHome) throw new Error('Missing isolated library home.');
  const directory = path.join(libraryHome, 'external-grace-backups');
  await mkdir(directory, { recursive: true });
  await desktopWindow.evaluate(async (backupDirectory) => {
    await window.electronAPI.invoke('save_backup_settings', { settings: {
      backup_dir: backupDirectory, extra_backup_dir: '', hourly_max_count: 1,
      daily_max_count: 0, weekly_max_count: 0, monthly_max_count: 0, total_size_limit_bytes: 1
    } });
  }, directory);
  const createBackup = () => desktopWindow.evaluate(async () =>
    window.electronAPI.invoke('backup_sqlite_database', {})) as Promise<{ destinationPath: string }>;
  const generated = await createBackup();
  const externalName = 'foliole-auto-250101-100000.db.gz';
  const externalPath = path.join(directory, externalName);
  await copyFile(generated.destinationPath, externalPath);
  const oldTime = new Date('2025-01-01T10:00:00Z');
  await utimes(externalPath, oldTime, oldTime);
  await createBackup();

  const dialog = await openBackupsSection(desktopWindow);
  await expect(dialog.getByRole('heading', { name: externalName })).toBeVisible();
});

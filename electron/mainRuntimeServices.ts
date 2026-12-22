import { runWithDatabaseConnectionOwner } from './database/connection.js';
import { markDatabaseReady, markDatabaseStartupFailed } from './database/databaseReadiness.js';
import { initializeDatabase } from './database/migrate.js';
import { finishInterruptedBackupRestore } from './database/restoredLibraryCompletion.js';
import { startSearchAliasMirror } from './database/searchAliasMirror.js';
import { upgradeLibraryBeforeStartup } from './database/startupLibraryUpgrade.js';
import { appendMainProcessDiagnosticLog } from './diagnostics/mainProcessDiagnostics.js';
import { startFeedScheduler } from './feed/feedRuntime.js';
import { startDesktopForegroundTime } from './foregroundTimeRuntime.js';
import { refreshGlobalClipShortcutFromSettings } from './globalClipShortcut.js';
import { seedStartupGuidedSample } from './guidedSampleStartupSeed.js';
import { appendBootEvent } from './ipc/boot.js';
import { initializeCssSnippetDirectory } from './ipc/cssSnippetFiles.js';
import { loadLibraryPathSettingsSync } from './ipc/libraryPaths.js';
import { installAppMenu } from './ipc/menu.js';
import { startDesktopReminders } from './reminders/desktopReminderRuntime.js';

export async function initializeRuntimeServices() {
  try {
    await appendBootEvent('database_init_start');
    await upgradeLibraryBeforeStartup((stage, payload = null) => { void appendBootEvent(stage, payload).catch(() => undefined); });
    await appendBootEvent('database_initialize_call_start');
    initializeDatabase((stage, payload = null) => {
      void appendBootEvent(stage, payload).catch((error) => appendMainProcessDiagnosticLog('boot_log_failed', {
        error,
        stage
      }));
    }, { deferSearchIndex: true, rebindMemberIdentity: true });
    await appendBootEvent('database_initialize_call_complete');
    if (await finishInterruptedBackupRestore()) await appendBootEvent('database_interrupted_restore_finished');
    try {
      await initializeCssSnippetDirectory(loadLibraryPathSettingsSync().library_home);
    } catch (error) {
      appendMainProcessDiagnosticLog('css_snippet_directory_init_failed', { error });
    }
    // A new library gets its guided sample before any window can read or edit it.
    await seedStartupGuidedSample();
    try {
      await startSearchAliasMirror();
    } catch (error) {
      appendMainProcessDiagnosticLog('search_alias_mirror_start_failed', { error });
    }
    refreshGlobalClipShortcutFromSettings();
    await appendBootEvent('database_init_complete');
    startDesktopForegroundTime();
    startDesktopReminders();
    // Startup tasks above may already be queued for the library, so Feed waits its turn too.
    try {
      await runWithDatabaseConnectionOwner(startFeedScheduler);
    } catch (error) {
      appendMainProcessDiagnosticLog('feed_scheduler_start_failed', { error });
    }
    installAppMenu();
    markDatabaseReady();
  } catch (error) {
    markDatabaseStartupFailed(error);
    throw error;
  }
}

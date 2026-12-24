import { app, BrowserWindow, powerMonitor } from 'electron';

import { stopAgentControlApiServer } from './agentControl/agentControlServer.js';
import { resolveFolioleAppVersion } from './appVersion.js';
import { clearAppQuittingForBackgroundPresence, markAppQuittingForBackgroundPresence } from './backgroundPresence.js';
import { shouldShowInitialWindow } from './backgroundStartup.js';
import { createBeforeQuitCoordinator } from './beforeQuitCoordinator.js';
import { stopClipper } from './clipper/clipperRuntime.js';
import { beginDatabaseStartup, markDatabaseStartupFailed } from './database/databaseReadiness.js';
import { waitForApplicationDatabaseRestoreSettlement } from './database/databaseRestoreSettlement.js';
import { loadOrCreateDesktopDeviceId } from './database/deviceIdentity.js';
import { stopSearchAliasMirror } from './database/searchAliasMirror.js';
import { flushCoalescedWorkspaceSearchInvalidations } from './database/searchIndexInvalidationCoalescer.js';
import { stopSearchIndexInvalidationScheduler } from './database/searchIndexInvalidationScheduler.js';
import { restoreDesktopSecurityScopedAccess, stopDesktopSecurityScopedAccess } from './desktopSecurityScopedAccess.js';
import { desktopTaskScheduler } from './desktopTaskScheduler.js';
import { installDevRendererReloadIntentWatcher } from './devRendererReloadIntent.js';
import { installDevRestartIntentWatcher } from './devRestartIntent.js';
import { stopDevScreenshotServer } from './devScreenshotServer.js';
import { appendMainProcessDiagnosticLog } from './diagnostics/mainProcessDiagnostics.js';
import { installExternalDocumentFileOpenLifecycle } from './externalDocumentFileOpen.js';
import { stopExternalSearchBackgroundRefresh } from './externalSearchBackgroundRefreshRuntime.js';
import { stopCloudFetchingDeploy } from './feed/cloudFetchingCommands.js';
import { stopFeedScheduler } from './feed/feedRuntime.js';
import { stopDesktopForegroundTime } from './foregroundTimeRuntime.js';
import {
  createGlobalCapturePanelLaunchIntent,
  createGlobalCapturePanelSingleInstanceData
} from './globalCapturePanelLaunchIntent.js';
import { prepareGlobalClipToInboxWindows } from './globalClipToInbox.js';
import { stopReadwiseBackgroundServices } from './import/readwiseBackgroundServices.js';
import {
  initializeRuntimeServicesAfterLibrarySetup,
  prepareInitialLibrarySetup,
  quitIfInitialLibrarySetupIsAbandoned,
  type InitialLibrarySetupPreparation
} from './initialLibrarySetup.js';
import { disposeAssistantCommandAdapter } from './ipc/assistantCommands.js';
import { disposeBackupSearchSessions } from './ipc/backupSearchSessions.js';
import { appendBootEvent } from './ipc/boot.js';
import { forwardWebviewEscape } from './ipc/hotkeyRecorderInput.js';
import { wasOpenedAtLogin } from './loginItemSettings.js';
import { installMacosDailyDebugExitHandler } from './macosDailyDebugExit.js';
import { installDatabaseBackedEntryPoints } from './mainDatabaseBackedEntryPoints.js';
import { initializeRuntimeServices } from './mainRuntimeServices.js';
import { startInitialMainWindow } from './mainStartup.js';
import {
  installSyncGroupJoinRequestFocusHandler,
  openOrCreateMainWindow,
  startCompanionSyncIfEnabled
} from './mainWindowLifecycle.js';
import { setMainWindow } from './mainWindowRegistry.js';
import { flushMirrorSync } from './mirror/mirrorSyncScheduler.js';
import { installNodeLinkOpenLifecycle } from './nodeLinkOpen.js';
import { flushReadingProgressForWindows } from './readingProgressWindowFlush.js';
import { stopDesktopReminders } from './reminders/desktopReminderRuntime.js';
import type { StartupRendererView } from './rendererLoader.js';
import { bindEmbeddedLinkPanelContents, installMainRuntimeDiagnostics } from './runtimeMainSupport.js';
import type { RuntimeMode } from './runtimeMode.js';
import { loadStartupErrorSurface } from './startupErrorSurface.js';
import type { StartupRendererAppearance } from './startupRendererPreparation.js';
import { isDesktopCompanionSyncParticipating } from './sync/desktopCompanionSyncPreference.js';
import { recoverDesktopSyncGroupDiscovery } from './sync/desktopSyncGroupAutoSync.js';
import { stopLanWorkspaceSyncServer } from './sync/lanWorkspaceSyncServer.js';
import { settleUnsavedContentForWindows } from './unsavedContentCloseGuard.js';
import { createUnsavedContentConfirmation } from './unsavedContentDialog.js';
import { installWebPageRepairRequests } from './webPageRepairRequest.js';

export interface MainLifecycleArgs {
  activateMainWindow: (window: BrowserWindow) => Promise<void>;
  createMainWindow: (
    startupAppearance?: StartupRendererAppearance | null,
    options?: { deferDatabaseBackedBindings?: boolean }
  ) => Promise<BrowserWindow>;
  installInvokeHandler: () => void;
  loadMainWindow: (window: BrowserWindow, startupView?: StartupRendererView | null) => Promise<void>;
  prepareStartupAppearance?: () => StartupRendererAppearance | null;
  runtimeMode: RuntimeMode;
}

function installSingleInstanceGate(runtimeMode: RuntimeMode, argv: readonly string[]) {
  if (runtimeMode.allowParallelInstance) {
    return;
  }
  if (!app.requestSingleInstanceLock(createGlobalCapturePanelSingleInstanceData(argv))) {
    app.quit();
    process.exit(0);
  }
}

function installBeforeQuitLifecycle() {
  installMacosDailyDebugExitHandler({ app, getWindows: () => BrowserWindow.getAllWindows() });
  const devRestartIntentWatcher = installDevRestartIntentWatcher({ app, getWindows: () => BrowserWindow.getAllWindows() });
  const devRendererReloadIntentWatcher = installDevRendererReloadIntentWatcher({ getWindows: () => BrowserWindow.getAllWindows() });
  let cloudDeploymentAtQuit: ReturnType<typeof stopCloudFetchingDeploy>;
  const coordinateBeforeQuit = createBeforeQuitCoordinator({
    confirm: () => settleUnsavedContentForWindows(BrowserWindow.getAllWindows(), createUnsavedContentConfirmation('quit')),
    onCancelled: clearAppQuittingForBackgroundPresence,
    prepare: () => {
      markAppQuittingForBackgroundPresence();
      devRestartIntentWatcher?.close();
      devRendererReloadIntentWatcher?.close();
      stopExternalSearchBackgroundRefresh();
      stopFeedScheduler();
      cloudDeploymentAtQuit = stopCloudFetchingDeploy();
      stopSearchIndexInvalidationScheduler();
      stopSearchAliasMirror();
      stopReadwiseBackgroundServices();
      stopDesktopReminders();
      stopDesktopSecurityScopedAccess();
      disposeAssistantCommandAdapter();
      void stopDevScreenshotServer().catch((error) => appendMainProcessDiagnosticLog('dev_screenshot_stop_failed', { error }));
      stopClipper();
      void stopAgentControlApiServer().catch((error) => appendMainProcessDiagnosticLog('agent_control_stop_failed', { error }));
      void stopLanWorkspaceSyncServer().catch((error) => appendMainProcessDiagnosticLog('lan_sync_stop_failed', { error }));
    },
    flush: async () => {
      await cloudDeploymentAtQuit;
      await stopDesktopForegroundTime();
      await flushReadingProgressForWindows(BrowserWindow.getAllWindows());
      await flushCoalescedWorkspaceSearchInvalidations();
      await waitForApplicationDatabaseRestoreSettlement();
      await disposeBackupSearchSessions();
      await flushMirrorSync({ forQuit: true });
      await desktopTaskScheduler.pauseResource('library');
    },
    onPrepareError: (error) => appendMainProcessDiagnosticLog('before_quit_prepare_failed', { error }),
    onFlushError: (error) => appendMainProcessDiagnosticLog('mirror_flush_on_quit_failed', { error }),
    quit: () => app.quit()
  });
  app.on('before-quit', coordinateBeforeQuit);
}

function installAppProcessDiagnostics() {
  installMainRuntimeDiagnostics();
  app.on('render-process-gone', (_, webContents, details) => appendMainProcessDiagnosticLog('render_process_gone', { ...details, url: webContents.getURL() }));
  app.on('child-process-gone', (_, details) => appendMainProcessDiagnosticLog('child_process_gone', { ...details }));
  app.on('web-contents-created', (_, contents) => {
    bindEmbeddedLinkPanelContents(contents);
    forwardWebviewEscape(contents);
  });
}

function installActivateLifecycle(openMainWindow: () => Promise<BrowserWindow | null>) {
  app.on('activate', async () => {
    await openMainWindow();
  });
}

function installWindowAllClosedLifecycle() {
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && process.platform !== 'win32') app.quit();
  });
}

function installSecondInstanceLifecycle(
  requestCapturePanel: (argv: readonly string[], additionalData?: unknown) => boolean,
  openNodeLink: (argv: readonly string[]) => boolean,
  openMainWindow: () => Promise<BrowserWindow | null>,
  enqueueExternalDocuments: (argv: string[]) => number
) {
  app.on('second-instance', (_event, argv, _workingDirectory, additionalData) => {
    if (!requestCapturePanel(argv, additionalData) && !openNodeLink(argv)) void openMainWindow();
    enqueueExternalDocuments(argv);
  });
}

async function prepareGlobalClipAfterStartup(startupMainWindow: Promise<BrowserWindow>) {
  await startupMainWindow;
  prepareGlobalClipToInboxWindows();
}

function createStartupMainWindow(
  args: MainLifecycleArgs,
  appearance: { backgroundColor: string } | null,
  setup: InitialLibrarySetupPreparation | null
) {
  return setup
    ? args.createMainWindow(appearance, { deferDatabaseBackedBindings: true })
    : args.createMainWindow(appearance);
}

function installSyncGroupResumeRecovery() {
  powerMonitor.on('resume', recoverDesktopSyncGroupDiscovery);
  app.once('will-quit', () => powerMonitor.removeListener('resume', recoverDesktopSyncGroupDiscovery));
}

function installEarlyMainLifecycle(runtimeMode: RuntimeMode, argv: readonly string[]) {
  installSingleInstanceGate(runtimeMode, argv);
  installBeforeQuitLifecycle();
}

export function installMainLifecycle(args: MainLifecycleArgs) {
  const externalDocumentFileOpen = installExternalDocumentFileOpenLifecycle();
  const capturePanelLaunchIntent = createGlobalCapturePanelLaunchIntent(process.argv);
  let startupMainWindowPromise: Promise<BrowserWindow> | null = null;
  const openMainWindow = async () => {
    if (startupMainWindowPromise) await startupMainWindowPromise;
    return openOrCreateMainWindow(args, externalDocumentFileOpen.setReadyWindow);
  };
  const nodeLinkOpen = installNodeLinkOpenLifecycle(openMainWindow);
  installWebPageRepairRequests();
  installEarlyMainLifecycle(args.runtimeMode, process.argv);
  installActivateLifecycle(openMainWindow);
  installSecondInstanceLifecycle(capturePanelLaunchIntent.request, nodeLinkOpen.receiveArgv, openMainWindow, externalDocumentFileOpen.enqueueFromArgv);
  app.whenReady().then(async () => {
    installSyncGroupResumeRecovery();
    restoreDesktopSecurityScopedAccess();
    installAppProcessDiagnostics();
    args.installInvokeHandler();
    await appendBootEvent('app_when_ready');
    const initialLibrarySetup = prepareInitialLibrarySetup();
    beginDatabaseStartup();
    startupMainWindowPromise = (async () => {
      const startupAppearance = args.prepareStartupAppearance?.() ?? null;
      const mainWindow = await createStartupMainWindow(args, startupAppearance, initialLibrarySetup);
      quitIfInitialLibrarySetupIsAbandoned(initialLibrarySetup, mainWindow);
      setMainWindow(mainWindow);
      await startInitialMainWindow(args, {
        failDatabaseStartup: markDatabaseStartupFailed,
        initializeRuntimeServices: () => initializeRuntimeServicesAfterLibrarySetup(
          initialLibrarySetup,
          initializeRuntimeServices,
          () => installDatabaseBackedEntryPoints(openMainWindow)
        ),
        ...(initialLibrarySetup ? { initialStartupView: initialLibrarySetup.startupView } : {}),
        installSyncGroupJoinRequestFocusHandler: () => installSyncGroupJoinRequestFocusHandler(openMainWindow),
        loadStartupErrorSurface: (input) => loadStartupErrorSurface({ ...input, loadMainWindow: args.loadMainWindow }),
        mainWindow,
        showInitialWindow: shouldShowInitialWindow({
          capturePanelLaunchIntent: capturePanelLaunchIntent.hasInitialIntent,
          openedAtLogin: wasOpenedAtLogin()
        }),
        startCompanionSyncIfEnabled: () => startCompanionSyncIfEnabled({
          appVersion: resolveFolioleAppVersion(app),
          isEnabled: isDesktopCompanionSyncParticipating,
          loadDeviceId: loadOrCreateDesktopDeviceId
        })
      });
      externalDocumentFileOpen.setReadyWindow(mainWindow);
      return mainWindow;
    })();
    try {
      await prepareGlobalClipAfterStartup(startupMainWindowPromise);
      capturePanelLaunchIntent.markReady();
    } finally {
      startupMainWindowPromise = null;
    }
    nodeLinkOpen.markStarted();
  });
  installWindowAllClosedLifecycle();
}

import { app, shell } from 'electron';

import { normalizeOpenExternalUrl } from '../../lib/platform/externalUrl.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { resolveFolioleAppVersion } from '../appVersion.js';
import { loadChangelog } from '../changelog.js';
import { loadDatabaseUpgradeStatus } from '../database/databaseUpgradeStatus.js';
import { runDesktopSupportLogAction } from '../diagnostics/desktopSupportLog.js';
import { copyDiagnosticReport } from '../diagnostics/diagnosticBundle.js';
import { loadArticleTargets, selectArticleTarget } from '../edgeReading/articleTargetSettings.js';
import { sendArticleToEdge } from '../edgeReading/sendArticleToEdge.js';
import { runFolioleCliInstallAction } from '../folioleCliInstallation.js';
import { openGlobalCaptureAccessibilitySettings } from '../globalClipIssueDialog.js';
import { getGlobalClipShortcutStatus } from '../globalClipShortcut.js';
import { readLinkPanelArticle, saveLinkPanelPage } from '../linkPanelArticle.js';
import { clearLinkPanelBrowsingData } from '../linkPanelBrowsingData.js';
import {
  isLoginItemSettingsSupported,
  loadLoginItemSettingsState,
  saveLoginItemSettingsState
} from '../loginItemSettings.js';
import { preflightMacosGlobalClipPermission } from '../macosGlobalClipCopy.js';
import { appendReadingPositionTraceRecord } from '../readingPositionTraceLog.js';

import { asString, asStringArray } from './commandParsers.js';
import type { InvokeContext } from './commands.js';
import type { InvokeRequest } from './contracts.js';
import { handleDisplayScaleCommand } from './displayScaleCommands.js';
import { listSystemFonts } from './fonts.js';
import { handleInitialLibrarySetupCommand } from './initialLibrarySetupCommands.js';
import { resolveAllowedLocalOpenPath } from './localOpenPathGuard.js';
import { syncAppMenuState } from './menu.js';
import { parseMenuHistoryState } from './menuHistoryState.js';
import { resolveAppPaths } from './paths.js';
import { handleSplitTopicPreferencesCommand } from './splitTopicPreferencesCommands.js';
import { handleWindowControlCommand, resolveTargetWindow } from './windowControlCommands.js';

function asShortcutAccelerators(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item) => {
      const raw = item as Record<string, unknown>;
      return {
        accelerator: typeof raw.accelerator === 'string' ? raw.accelerator : '',
        commandId: typeof raw.commandId === 'string' ? raw.commandId : ''
      };
    })
    .filter((item) => item.accelerator.trim() && item.commandId.trim());
}

export function getDesktopHostCapabilities(
  platform = process.platform,
  packaged = app.isPackaged,
  shortcutStatus = getGlobalClipShortcutStatus(platform),
  globalCapturePermission = platform === 'win32' ? 'notRequired' : 'unavailable'
) {
  return {
    globalCaptureShortcutLabel: shortcutStatus.globalCaptureShortcutLabel,
    globalCaptureShortcutRegistered: shortcutStatus.globalCaptureShortcutRegistered,
    globalCapturePermission,
    globalCaptureSupported: platform === 'win32' || platform === 'darwin',
    globalCaptureToastPositionSupported: platform === 'darwin',
    loginItemSupported: isLoginItemSettingsSupported(platform, packaged)
  };
}

async function loadDesktopHostCapabilities() {
  const permission = process.platform === 'darwin'
    ? await preflightMacosGlobalClipPermission()
    : process.platform === 'win32' ? 'notRequired' : 'unavailable';
  return getDesktopHostCapabilities(process.platform, app.isPackaged, getGlobalClipShortcutStatus(), permission);
}

async function openSystemSettings() {
  const error = await shell.openPath('/System/Applications/System Settings.app');
  if (error) throw new Error(error);
  return null;
}

function handleCliInstallCommand(request: InvokeRequest, context?: InvokeContext) {
  if (request.command !== NATIVE_COMMANDS.folioleCliInstall) return undefined;
  const args = (request.args ?? {}) as Record<string, unknown>;
  const action = asString(args.action, 'action');
  if (!['install', 'remove', 'repair', 'status'].includes(action)) throw new Error('invalid CLI install action');
  return runFolioleCliInstallAction(
    action as 'install' | 'remove' | 'repair' | 'status', resolveTargetWindow(context)
  );
}

function handleUtilityCommand(request: InvokeRequest) {
  const args = (request.args ?? {}) as Record<string, unknown>;

  if (request.command === NATIVE_COMMANDS.appendReadingPositionTraceLog) {
    return appendReadingPositionTraceRecord({
      event: asString(args.event, 'event'),
      payload: args.payload,
      timestamp: Number(args.timestamp ?? Date.now())
    });
  }
  if (request.command === NATIVE_COMMANDS.openExternalUrl) {
    const url = normalizeOpenExternalUrl(asString(args.url, 'url'));
    if (!url) return null;
    return shell.openExternal(url).then(() => null);
  }
  if (request.command === NATIVE_COMMANDS.loadChangelog) return loadChangelog(args);
  if (request.command === NATIVE_COMMANDS.openLocalPath) {
    const targetPath = resolveAllowedLocalOpenPath(asString(args.path, 'path'), resolveAppPaths());
    if (!targetPath) {
      return null;
    }
    return shell.openPath(targetPath).then(() => null);
  }

  if (request.command === NATIVE_COMMANDS.resolveAppPaths) {
    return resolveAppPaths();
  }
  if (request.command === NATIVE_COMMANDS.listSystemFonts) {
    return listSystemFonts();
  }
  if (request.command === NATIVE_COMMANDS.loadDesktopHostCapabilities) {
    return loadDesktopHostCapabilities();
  }
  if (request.command === NATIVE_COMMANDS.loadLoginItemSettings) {
    return loadLoginItemSettingsState();
  }
  if (request.command === NATIVE_COMMANDS.saveLoginItemSettings) {
    return saveLoginItemSettingsState(args.enabled === true);
  }
  if (request.command === NATIVE_COMMANDS.loadPerformanceMemorySnapshot) {
    return {
      main_process_rss_bytes: process.memoryUsage().rss
    };
  }
  if (request.command === NATIVE_COMMANDS.clearLinkPanelBrowsingData) {
    return clearLinkPanelBrowsingData();
  }
  if (request.command === NATIVE_COMMANDS.copyDiagnosticReport) {
    return copyDiagnosticReport({ app, scope: args.scope === 'errors' ? 'errors' : 'full' });
  }
  if (request.command === NATIVE_COMMANDS.syncAppMenuState) {
    syncAppMenuState(asStringArray(args.enabledCommandIds, 'enabledCommandIds'), asShortcutAccelerators(args.shortcutAccelerators), undefined,
      parseMenuHistoryState(args.history));
    return null;
  }
  if (request.command === NATIVE_COMMANDS.appGetVersion) {
    return resolveFolioleAppVersion(app);
  }
  return undefined;
}

export async function handleWindowAndUtilityCommand(request: InvokeRequest, context?: InvokeContext): Promise<unknown> {
  if (request.command === NATIVE_COMMANDS.openWindowsDefaultAppSettings) {
    if (process.platform !== 'win32') throw new Error('windows_default_app_settings_unavailable');
    await shell.openExternal('ms-settings:defaultapps');
    return null;
  }
  if (request.command === NATIVE_COMMANDS.openGlobalCaptureAccessibilitySettings) {
    return openGlobalCaptureAccessibilitySettings();
  }
  if (request.command === NATIVE_COMMANDS.openImportPermissionSettings) {
    return process.platform === 'darwin' ? openSystemSettings() : null;
  }
  if (request.command === NATIVE_COMMANDS.openSyncGroupLocalNetworkSettings) {
    if (process.platform !== 'darwin') throw new Error('local_network_settings_unavailable');
    return openSystemSettings();
  }
  if (request.command === NATIVE_COMMANDS.desktopSupportLog) {
    const args = request.args;
    return runDesktopSupportLogAction(args?.action,
      args && 'startedAt' in args ? args.startedAt : undefined, args && 'entry' in args ? args.entry : undefined);
  }
  const splitTopicPreferencesResult = handleSplitTopicPreferencesCommand(request);
  if (splitTopicPreferencesResult !== undefined) return splitTopicPreferencesResult;
  const displayScaleResult = handleDisplayScaleCommand(request, context);
  if (displayScaleResult !== undefined) return displayScaleResult;
  if (request.command === NATIVE_COMMANDS.loadDatabaseUpgradeStatus) return loadDatabaseUpgradeStatus();
  const setupResult = handleInitialLibrarySetupCommand(request, resolveTargetWindow(context));
  if (setupResult !== undefined) return setupResult;
  if (request.command === NATIVE_COMMANDS.readLinkPanelArticle) {
    return readLinkPanelArticle((request.args as Record<string, unknown> | undefined)?.webContentsId, context?.sender);
  }
  if (request.command === NATIVE_COMMANDS.saveLinkPanelPage) {
    return saveLinkPanelPage((request.args as Record<string, unknown> | undefined)?.webContentsId, context?.sender);
  }
  const cliInstallResult = handleCliInstallCommand(request, context);
  if (cliInstallResult !== undefined) return cliInstallResult;
  if (request.command === NATIVE_COMMANDS.loadArticleTargets) return loadArticleTargets();
  if (request.command === NATIVE_COMMANDS.selectArticleTarget) {
    const args = (request.args ?? {}) as Record<string, unknown>;
    return selectArticleTarget(asString(args.id, 'id'));
  }
  if (request.command === NATIVE_COMMANDS.sendArticleToEdge) {
    const args = (request.args ?? {}) as Record<string, unknown>;
    return sendArticleToEdge({
      title: asString(args.title, 'title'),
      markdown: asString(args.markdown, 'markdown'),
      leafSvg: asString(args.leafSvg, 'leafSvg'),
      language: asString(args.language, 'language'),
      contentsLabel: asString(args.contentsLabel, 'contentsLabel')
    });
  }
  const utilityResult = handleUtilityCommand(request);
  if (utilityResult !== undefined) {
    return utilityResult;
  }
  return handleWindowControlCommand(request, context);
}

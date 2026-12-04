import React from 'react';
import ReactDOM from 'react-dom/client';

import './app/styles.css';
import { syncAppSettingsWithRuntime } from './shared/platform/appSettingsSync';
import {
  reportRuntimeAppReady,
  reportRuntimeBootStage,
  reportRuntimeBridgeReady,
  resolveRuntimeAppPaths
} from './shared/platform/bridge';
import { loadDatabaseUpgradeStatus, subscribeDatabaseUpgradeStatusChanged } from './shared/platform/desktop/databaseUpgradeRuntime';
import { installDesktopDebugProbe } from './shared/platform/desktopDebugProbe';
import { installRendererLongTaskLog } from './shared/platform/diagnostics/rendererLongTaskLog';
import { installRendererErrorDiagnostics } from './shared/platform/rendererErrorDiagnostics';
import { isRuntimeInvokeAvailable } from './shared/platform/runtimeInvoke';
import { logRuntimeError } from './shared/platform/runtimeLogging';
import { runDesktopSupportLogAction } from './shared/platform/supportLog/desktopSupportLog';
import { renderStartupErrorView } from './shared/ui/StartupSurface';
import { watchStartupDatabaseUpgrade } from './shared/ui/StartupUpgradeSurface';
import { bootstrapApp } from './startupBootstrap';
import { createStartupErrorActions, resolveStartupView } from './startupViewMode';
import { registerStartupWatchdog } from './startupWatchdog';
import { renderInitialLibrarySetup } from './surfaces/initialLibrarySetup/renderInitialLibrarySetup';

const ROOT_ID = 'root';
let stopStartupLoading: (() => void) | undefined;
const STARTUP_RESOURCE_SAMPLE_LIMIT = 16;
type EditorInputDiagnosticsPanelGlobal = typeof globalThis & {
  __FOLIOLE_EDITOR_INPUT_DIAG_PANEL?: boolean;
};

const LazyEditorInputDiagnosticsPanel = React.lazy(() =>
  import('./app/components/EditorInputDiagnosticsPanel').then((module) => ({
    default: module.EditorInputDiagnosticsPanel
  }))
);

function isEditorInputDiagnosticsPanelEnabled() {
  return (globalThis as EditorInputDiagnosticsPanelGlobal).__FOLIOLE_EDITOR_INPUT_DIAG_PANEL === true;
}

function renderEditorInputDiagnosticsPanel() {
  if (!import.meta.env.DEV || !isEditorInputDiagnosticsPanelEnabled()) {
    return null;
  }
  return (
    <React.Suspense fallback={null}>
      <LazyEditorInputDiagnosticsPanel />
    </React.Suspense>
  );
}

function renderStartupError(message: string) {
  stopStartupLoading?.();
  const rootElement = document.getElementById(ROOT_ID);
  if (!rootElement) {
    logRuntimeError('startup root missing', {
      action: 'render_startup_error',
      area: 'bridge',
      message
    });
    return;
  }

  renderStartupErrorView(rootElement, message);
}

function hideBootSkeleton() {
  document.body.dataset.bootSkeleton = 'hidden';
}

function renderStartupViewIfRequested() {
  const startupView = resolveStartupView(window.location.search);
  if (!startupView) {
    return false;
  }
  const rootElement = document.getElementById(ROOT_ID);
  if (!rootElement) {
    renderStartupError('Missing #root element in index.html.');
    return true;
  }
  registerBootDiagnostics();
  reportRuntimeBootStage('startup_surface_render', { kind: startupView.kind });
  hideBootSkeleton();
  if (startupView.kind === 'library-setup') {
    renderInitialLibrarySetup(rootElement);
    return true;
  }
  renderStartupErrorView(
    rootElement,
    {
      logPath: startupView.logPath,
      message: startupView.errorSummary,
      moduleLabel: startupView.moduleLabel
    },
    createStartupErrorActions({
      logPath: startupView.logPath,
      reportActionFailure: (action, error) => {
        reportRuntimeBootStage('startup_error_action_failed', {
          action,
          message: error instanceof Error ? error.message : String(error)
        });
      }
    })
  );
  reportRuntimeAppReady({
    href: window.location.href,
    readyState: document.readyState,
    source: 'startup_error_surface'
  });
  return true;
}

function registerBootDiagnostics() {
  window.addEventListener('error', (event) => {
    reportRuntimeBootStage('window_error', {
      message: event.message,
      source: event.filename,
      line: event.lineno,
      column: event.colno
    });
  });
  window.addEventListener('unhandledrejection', (event) => {
    reportRuntimeBootStage('unhandled_rejection', {
      reason: String(event.reason)
    });
  });
}

function reportPendingModuleImport(stage: string, startedAt: number) {
  reportRuntimeBootStage(stage, {
    durationMs: Math.round(performance.now() - startedAt),
    resources: collectStartupResourceTimings()
  });
}

function collectStartupResourceTimings() {
  return performance
    .getEntriesByType('resource')
    .map((entry) => ({
      duration: Math.round(entry.duration),
      name: entry.name,
      startTime: Math.round(entry.startTime)
    }))
    .sort((left, right) => right.duration - left.duration)
    .slice(0, STARTUP_RESOURCE_SAMPLE_LIMIT);
}

async function mountApp() {
  const rootElement = document.getElementById(ROOT_ID);
  if (!rootElement) {
    renderStartupError('Missing #root element in index.html.');
    return;
  }

  registerBootDiagnostics();

  const bootContext = {
    href: window.location.href,
    readyState: document.readyState,
    nativeInvokeReady: isRuntimeInvokeAvailable(),
    resources: collectStartupResourceTimings(),
    userAgent: navigator.userAgent
  };
  console.info('[startup] boot context', {
    ...bootContext
  });
  reportRuntimeBootStage('boot_context', bootContext);

  reportRuntimeBootStage('app_module_import_start');
  const appImportStartedAt = performance.now();
  const appImportPendingTimer = window.setTimeout(
    () => reportPendingModuleImport('app_module_import_pending', appImportStartedAt),
    8000
  );
  const { App } = await import('./app/App');
  window.clearTimeout(appImportPendingTimer);
  reportRuntimeBootStage('app_module_import_complete');
  reportRuntimeBootStage('startup_error_boundary_import_start');
  const { StartupErrorBoundary } = await import('./shared/ui/StartupErrorBoundary');
  reportRuntimeBootStage('startup_error_boundary_import_complete');

  reportRuntimeBootStage('react_render_call_start');
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <StartupErrorBoundary
        moduleLabel="Desktop renderer"
        onError={(error, info) => {
          stopStartupLoading?.();
          reportRuntimeBootStage('renderer_error_boundary', {
            componentStack: info.componentStack,
            message: error.message
          });
        }}
      >
        <App />
        {renderEditorInputDiagnosticsPanel()}
      </StartupErrorBoundary>
    </React.StrictMode>
  );
  reportRuntimeBootStage('react_render_call_complete');
  reportRuntimeBootStage('react_render_committed');
  registerStartupWatchdog(ROOT_ID);
}

async function reportDesktopBridgeReady() {
  const appPaths = await resolveRuntimeAppPaths();
  if (!appPaths) {
    return;
  }
  reportRuntimeBridgeReady({
    appDataDir: appPaths.appDataDir,
    appCacheDir: appPaths.appCacheDir,
    appConfigDir: appPaths.appConfigDir,
    appLogDir: appPaths.appLogDir,
    bridgeAvailable: true,
    href: window.location.href,
    readyState: document.readyState
  });
}

installDesktopDebugProbe();
installRendererErrorDiagnostics();
installRendererLongTaskLog();
if (!renderStartupViewIfRequested()) {
  if (isRuntimeInvokeAvailable()) {
    stopStartupLoading = watchStartupDatabaseUpgrade(loadDatabaseUpgradeStatus, subscribeDatabaseUpgradeStatusChanged);
    void runDesktopSupportLogAction('status').catch(() => undefined);
  }
  bootstrapApp({
    mountApp,
    renderStartupError,
    reportBootStage: reportRuntimeBootStage,
    reportBridgeReady: reportDesktopBridgeReady,
    syncAppSettings: syncAppSettingsWithRuntime
  });
}

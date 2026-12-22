import './companionSchemaRuntime';
import React from 'react';
import ReactDOM from 'react-dom/client';

import '../app/styles.css';
import './companionMinimal.css';
import { providePdfReaderSessionSink } from '../features/pdf/model/pdfReaderSession';
import {
  installCompanionSlowOperationLog, readCompanionSlowOperations, recordCompanionReaderSession
} from '../shared/platform/companion/runtime/companionSlowOperations';
import { getCompanionRuntimeCapability } from '../shared/platform/companionRuntimeCapabilities';
import { provideSupportLogSlowOperations } from '../shared/platform/supportLog/supportLog';
import { StartupErrorBoundary } from '../shared/ui/StartupErrorBoundary';

import { CompanionApp } from './CompanionApp';
import { installCompanionWebViewCompatibilityPolyfills } from './companionWebViewCompatibility';
import type { AcceptanceResult } from './iosBridgeAcceptance';

installCompanionWebViewCompatibilityPolyfills();
installCompanionSlowOperationLog();
provideSupportLogSlowOperations(readCompanionSlowOperations);
providePdfReaderSessionSink(recordCompanionReaderSession);
if (getCompanionRuntimeCapability().kind === 'android-native') {
  document.documentElement.dataset.companionPlatform = 'android';
}

const isIosBridgeAcceptance = import.meta.env.VITE_FOLIOLE_IOS_BRIDGE_ACCEPTANCE === '1';
const iosAcceptanceScenario = import.meta.env.VITE_FOLIOLE_IOS_BRIDGE_ACCEPTANCE_SCENARIO;
const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Missing #root element in companion entry.');
}

if (isIosBridgeAcceptance) {
  const module = iosAcceptanceScenario === 'library-capacity'
    ? import('./capacityAcceptance').then(({ mountCapacityAcceptance }) => mountCapacityAcceptance(rootElement))
    : iosAcceptanceScenario === 'remediation-performance'
      ? import('./remediationPerformanceAcceptance').then(({ mountRemediationPerformanceAcceptance }) =>
        mountRemediationPerformanceAcceptance(rootElement))
    : iosAcceptanceScenario === 'request-snapshot'
      ? import('./requestSnapshotAcceptance').then(({ mountRequestSnapshotAcceptance }) =>
        mountRequestSnapshotAcceptance(rootElement))
    : iosAcceptanceScenario === 'readonly-snapshot'
      ? import('./readonlySnapshotAcceptance').then(({ mountReadonlySnapshotAcceptance }) =>
        mountReadonlySnapshotAcceptance(rootElement))
    : iosAcceptanceScenario === 'library-capacity-workspace'
      ? import('./capacityWorkspaceAcceptance').then(({ mountCapacityWorkspaceAcceptance }) =>
        mountCapacityWorkspaceAcceptance(rootElement))
    : iosAcceptanceScenario === 'foreground-sync-lifecycle'
    ? import('./iosForegroundSyncLifecycleAcceptance').then(({ runIosForegroundSyncLifecycleAcceptance }) =>
      runIosForegroundSyncLifecycleAcceptance(rootElement))
    : iosAcceptanceScenario === 'resource-provider-failover'
      ? import('./iosResourceProviderFailoverAcceptance').then(({ runIosResourceProviderFailoverAcceptance }) =>
        runIosResourceProviderFailoverAcceptance())
    : iosAcceptanceScenario === 'content-resource-read'
    ? import('./iosContentResourceAcceptance').then(({ runIosContentResourceAcceptance }) => runIosContentResourceAcceptance())
    : iosAcceptanceScenario === 'state-writeback-runtime'
      ? import('./iosStateWritebackAcceptance').then(({ runIosStateWritebackAcceptance }) => runIosStateWritebackAcceptance())
    : iosAcceptanceScenario === 'database-upgrade-runtime'
      ? import('./iosDatabaseUpgradeAcceptance').then(({ runIosDatabaseUpgradeAcceptance }) => runIosDatabaseUpgradeAcceptance())
    : iosAcceptanceScenario === 'device-identity'
      ? import('./iosDeviceIdentityAcceptance').then(({ runIosDeviceIdentityAcceptance }) =>
        runIosDeviceIdentityAcceptance())
    : iosAcceptanceScenario === 'sync-pack-runtime'
      ? import('./iosSyncPackAcceptance').then(({ runIosSyncPackAcceptance }) => runIosSyncPackAcceptance())
    : iosAcceptanceScenario === 'sync-group-discovery-events'
      ? import('./iosSyncGroupDiscoveryAcceptance').then(({ runIosSyncGroupDiscoveryAcceptance }) =>
        runIosSyncGroupDiscoveryAcceptance())
    : iosAcceptanceScenario === 'sync-trigger-runtime'
      ? import('./iosSyncTriggerAcceptance').then(({ runIosSyncTriggerAcceptance }) =>
        runIosSyncTriggerAcceptance())
      : import('./iosBridgeAcceptance').then(({ runIosBridgeAcceptance }) => runIosBridgeAcceptance());
  void module.catch((error) => {
    window.webkit?.messageHandlers?.folioleBridgeAcceptance?.postMessage({
      error: error instanceof Error ? error.message : String(error),
      phase: 'failed',
      scenario: (iosAcceptanceScenario ?? 'sync-group-signed-transport') as AcceptanceResult['scenario'],
      status: 'failed'
    });
  });
} else {
  const renderer = ReactDOM.createRoot(rootElement);
  if (import.meta.env.DEV && window.__FOLIOLE_COMPANION_PREVIEW_HOST__ !== undefined)
    window.__foliolePreviewUnmount = () => renderer.unmount();
  // The main module is running, so the offline Android failure screen is no longer needed.
  window.dispatchEvent(new Event('foliole-companion-startup-settled'));
  renderer.render(
    <React.StrictMode>
      <StartupErrorBoundary moduleLabel="Companion renderer">
        <CompanionApp />
      </StartupErrorBoundary>
    </React.StrictMode>
  );
}

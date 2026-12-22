import { readdirSync } from 'node:fs';
import path from 'node:path';

import { isTestFilePath, normalizeTestPath } from './test-collection-policy.mjs';

// Tests outside scripts/macos whose macOS cases are skipped on the Ubuntu and Windows jobs.
// desktopDnsSdResponsiveness is left out: Bonjour registration does not work on the hosted macOS
// image, so its macOS-only exit mode stays a local check.
export const MACOS_GATED_TESTS = [
  'electron/database/startupMemberIdentity.integration.test.ts',
  'electron/sync/desktopDnsSd.test.ts',
  'electron/sync/desktopWebDavAuthenticatedBaseline.integration.test.ts',
  'electron/sync/desktopWebDavRelaySettings.sqlite.test.ts',
  'electron/sync/desktopWebDavSendWindow.integration.test.ts',
  'scripts/build/mobile-folder-backup-jni.test.mjs',
  'scripts/build/mobile-folder-backup.test.mjs',
  'scripts/desktop-update-compatibility-gate.integration.test.mjs',
  'scripts/quality/run-quality-fast.test.mjs',
  'scripts/security/security-toolchain-compatibility.test.mjs',
  'scripts/sync/ios-capacitor-sqlite-capability-gate.test.mjs',
  'src/shared/platform/companion/network/companionWebDavRelay.integration.test.ts'
];

export function collectMacosHostTestFiles() {
  const macosScripts = readdirSync('scripts/macos', { recursive: true })
    .map((entry) => path.posix.join('scripts/macos', normalizeTestPath(entry)))
    .filter(isTestFilePath);
  return [...macosScripts, ...MACOS_GATED_TESTS].sort();
}

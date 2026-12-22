import path from 'node:path';

import { isWindowsNativePreviewTest } from '../run-windows-test-bucket.mjs';
import { isWindowsHostScriptTest } from '../script-test-windows-host-files.mjs';
import { SHARED_TEST_BUCKETS } from '../shared-test-bucket-config.mjs';
import { isDesktopSourceTestPath, isScriptTestPath } from '../test-collection-policy.mjs';

const SHARED_TARGETS = SHARED_TEST_BUCKETS.flatMap(({ targets }) => targets);

const underTarget = (file, target) => file === target || file.startsWith(`${target}/`);

// Mirrors the test sets of the hosted Windows leaves: shared, desktop source,
// Electron, Windows core, and the Windows tooling projection.
const WINDOWS_REMOTE_OWNERS = [
  (file) => SHARED_TARGETS.some((target) => underTarget(file, target)),
  isDesktopSourceTestPath,
  (file) => file.startsWith('electron/')
    || (file.startsWith('scripts/') && path.posix.basename(file).includes('electron')),
  (file) => file.startsWith('scripts/windows/') && file.endsWith('.test.mjs')
    && !isWindowsNativePreviewTest(file),
  (file) => isScriptTestPath(file) && isWindowsHostScriptTest(file)
];

export function isWindowsRemoteTestFile(file) {
  return WINDOWS_REMOTE_OWNERS.some((owns) => owns(file));
}

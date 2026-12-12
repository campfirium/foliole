import fs from 'node:fs';

import { resolveDefaultImportRoot } from '../../lib/platform/libraryPaths.js';
import type { NativeLibraryPaths } from '../../lib/platform/nativeUtilityContract.js';

import { migrateLegacyDefaultInbox } from './libraryPathLegacyInboxMigration.js';

export function prepareLibraryDirectories(paths: NativeLibraryPaths) {
  fs.mkdirSync(paths.data_dir, { recursive: true });
  fs.mkdirSync(paths.assets_dir, { recursive: true });
  fs.mkdirSync(resolveDefaultImportRoot(paths.library_home), { recursive: true });
  fs.mkdirSync(paths.inbox, { recursive: true });
  migrateLegacyDefaultInbox(paths);
  fs.mkdirSync(paths.mirror, { recursive: true });
}

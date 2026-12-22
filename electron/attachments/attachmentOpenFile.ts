import fs from 'node:fs';
import path from 'node:path';

import { shell } from 'electron';

import { parseCanonicalAttachmentStorageKey } from '../../lib/platform/attachmentResource.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { resolveRuntimeDataPaths } from '../database/runtimeDataPaths.js';

import { attachmentTrashDirectory } from './attachmentTrashFiles.js';

/** Opens a library or trashed attachment in the system viewer, so a file no topic shows can still be looked at. */
export async function openAttachmentFile(storageKey: string, inTrash: boolean) {
  if (!parseCanonicalAttachmentStorageKey(storageKey)) return { status: 'invalid' as const };
  const { assetsDir } = await runWithDatabaseConnectionOwner(resolveRuntimeDataPaths);
  const filePath = path.join(inTrash ? attachmentTrashDirectory(assetsDir) : assetsDir, storageKey);
  if (!fs.existsSync(filePath)) return { status: 'missing_file' as const };
  return (await shell.openPath(filePath)) ? { status: 'failed' as const } : { status: 'opened' as const };
}

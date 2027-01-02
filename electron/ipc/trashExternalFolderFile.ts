import path from 'node:path';

import { shell } from 'electron';

import type { NativeExternalFileTrashResult } from '../../lib/platform/nativeLocalFileCommandMap.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { isConfiguredFolderDocument, retireConfiguredFolderDocument } from '../database/externalFolderFileRefresh.js';
import { removeLocalFiles } from '../database/localFiles.js';

/**
 * Moves one file of a folder connected on this computer to the system trash. Any other path is refused, so
 * mirrors of other devices, Readwise documents and files outside the connected folders stay out of reach.
 */
export async function trashExternalFolderFile(filePath: string): Promise<NativeExternalFileTrashResult> {
  const absolutePath = path.resolve(filePath);
  if (!await runWithDatabaseConnectionOwner(() => isConfiguredFolderDocument(absolutePath))) {
    return { status: 'refused' };
  }
  try {
    await shell.trashItem(absolutePath);
  } catch (error) {
    console.error('Failed to move an external file to the system trash', error);
    return { status: 'failed' };
  }
  await runWithDatabaseConnectionOwner(() => {
    retireConfiguredFolderDocument(absolutePath, new Date().toISOString());
    removeLocalFiles([absolutePath]);
  });
  return { status: 'trashed' };
}

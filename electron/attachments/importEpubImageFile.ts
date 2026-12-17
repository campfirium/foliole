import { stat } from 'node:fs/promises';

import { FRAMED_SYNC_RESOURCE_AVAILABILITY_SQL } from '../../lib/core/database/framedSyncResourceAvailability.js';
import type { NativeImportLocalImageAttachmentResult } from '../../lib/platform/nativeStorageContract.js';
import { runWithDatabaseConnectionOwner, openDatabaseConnection } from '../database/connection.js';
import { readImageIntrinsicSize } from '../import/imageIntrinsicSize.js';

import { runWithImageAttachmentHashOwner } from './imageAttachmentHashOwner.js';
import { prepareCanonicalImageAttachmentFile, readAttachmentPrefix, stageManagedAttachmentFileCopy } from './managedAttachmentFileCopy.js';

export async function importEpubImageFile(input: {
  sourcePath: string; nodeId: string; originalName: string; errorSource: string;
}): Promise<NativeImportLocalImageAttachmentResult> {
  const canonical = await prepareCanonicalImageAttachmentFile(input.sourcePath);
  if (!canonical) return {
    status: 'error', error_code: 'unsupported_format', message: 'The EPUB image format is unsupported.', source_path: input.errorSource
  };
  return runWithImageAttachmentHashOwner(canonical.hash, async () => {
    const exists = await runWithDatabaseConnectionOwner(() => openDatabaseConnection().driver.queryOne(
      'SELECT id FROM nodes WHERE id = ?', [input.nodeId]
    ));
    if (!exists) return {
      status: 'error', error_code: 'node_not_found', message: 'The target node does not exist.', source_path: input.errorSource
    };
    const stage = await stageManagedAttachmentFileCopy({
      sourcePath: input.sourcePath, contentHash: canonical.hash, mimeType: canonical.mimeType, originalName: input.originalName,
      ...(canonical.bytes ? { bytes: canonical.bytes } : {})
    });
    await runWithDatabaseConnectionOwner(() => openDatabaseConnection().driver.execute(
      FRAMED_SYNC_RESOURCE_AVAILABILITY_SQL, [canonical.hash, 1]));
    return {
      status: 'imported', attachment_id: canonical.hash, hash: canonical.hash, mime_type: canonical.mimeType,
      size_bytes: canonical.sizeBytes, storage_key: canonical.storageKey, original_name: input.originalName,
      created_at: (await stat(stage.storagePath)).birthtime.toISOString(), attachment_record: stage.createdFile ? 'created' : 'reused',
      stored_file: stage.createdFile ? 'created' : 'reused',
      intrinsic_size: readImageIntrinsicSize(canonical.bytes ?? await readAttachmentPrefix(input.sourcePath))
    };
  });
}

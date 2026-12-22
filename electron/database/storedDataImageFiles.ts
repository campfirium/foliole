import { createHash } from 'node:crypto';
import fs from 'node:fs';

import type { ImportDataImage } from '../../lib/core/import/importDataImages.js';
import { writeAndFlushSync } from '../attachments/durableAttachmentFile.js';
import { resolveAttachmentStorageKeyPath } from '../attachments/storagePath.js';

const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** Free of Electron imports for the upgrade worker. A file left by an interrupted run is replaced. */
export function writeStoredDataImageFiles(assetsDir: string, images: ImportDataImage[]) {
  for (const image of images) {
    const target = resolveAttachmentStorageKeyPath(assetsDir, image.storageKey);
    if (fs.existsSync(target) && digest(fs.readFileSync(target)) === image.hash) continue;
    fs.mkdirSync(assetsDir, { recursive: true });
    const temporary = `${target}.partial`;
    writeAndFlushSync(temporary, image.bytes, 'w');
    fs.renameSync(temporary, target);
  }
}

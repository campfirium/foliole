import { useEffect, useState } from 'react';

import type { AttachmentFileEntry, AttachmentMaintenanceRequest, UnreferencedAttachment } from '../../../../lib/platform/attachmentMaintenanceContract';
import { runAttachmentMaintenance } from '../../../shared/platform/attachments/attachmentMaintenance';

export type AttachmentCleanupLoad =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; threshold: number; trash: AttachmentFileEntry[]; unreferenced: UnreferencedAttachment[] };

/**
 * One read serves both cleanup tabs, since a file moving to or from the trash changes both lists. Every change
 * rechecks references in the main process and then reloads.
 */
export function useAttachmentCleanup() {
  const [load, setLoad] = useState<AttachmentCleanupLoad>({ status: 'loading' });
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    let current = true;
    runAttachmentMaintenance({ action: 'unreferenced' })
      .then((status) => {
        if (!current) return;
        setLoad(status?.unreferenced
          ? { status: 'ready', threshold: status.observationThreshold, trash: status.trash, unreferenced: status.unreferenced }
          : { status: 'failed' });
      })
      .catch(() => { if (current) setLoad({ status: 'failed' }); });
    return () => { current = false; };
  }, [generation]);
  const change = async (request: AttachmentMaintenanceRequest) => {
    await runAttachmentMaintenance(request).catch(() => undefined);
    setGeneration((value) => value + 1);
  };
  return {
    load,
    remove: (storageKeys: string[]) => change({ action: 'remove-trash-files', storageKeys }),
    restore: (storageKeys: string[]) => change({ action: 'restore', storageKeys }),
    trash: (storageKeys: string[]) => change({ action: 'trash-files', storageKeys })
  };
}

export function cleanupBytes(files: readonly AttachmentFileEntry[]) {
  return files.reduce((sum, file) => sum + file.sizeBytes, 0);
}

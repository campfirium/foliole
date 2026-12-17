import { useEffect, useState } from 'react';

import type { AttachmentFileEntry, AttachmentMaintenanceRequest, UnreferencedAttachment } from '../../../../lib/platform/attachmentMaintenanceContract';
import { runAttachmentMaintenance } from '../../../shared/platform/attachments/attachmentMaintenance';

export type AttachmentCleanupLoad =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; trash: AttachmentFileEntry[]; unreferenced: UnreferencedAttachment[] };

/**
 * Text typed in the editor reaches the database after a short delay. References are read from the database,
 * so an image pasted a moment ago must be written first or it would be listed as unused.
 */
async function writePendingEditorText() {
  const flush = (window as Window & { __folioleFlushPendingEditorDraftBeforeClose?: () => Promise<boolean> })
    .__folioleFlushPendingEditorDraftBeforeClose;
  if (await flush?.() === false) throw new Error('attachment_cleanup_editor_unsaved');
}

/**
 * One read serves both cleanup tabs, since a file moving to or from the trash changes both lists. Every change
 * rechecks references in the main process and then reloads.
 */
export function useAttachmentCleanup() {
  const [load, setLoad] = useState<AttachmentCleanupLoad>({ status: 'loading' });
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    let current = true;
    writePendingEditorText()
      .then(() => runAttachmentMaintenance({ action: 'unreferenced' }))
      .then((status) => {
        if (!current) return;
        setLoad(status?.unreferenced
          ? { status: 'ready', trash: status.trash, unreferenced: status.unreferenced }
          : { status: 'failed' });
      })
      .catch(() => { if (current) setLoad({ status: 'failed' }); });
    return () => { current = false; };
  }, [generation]);
  const change = async (request: AttachmentMaintenanceRequest) => {
    await writePendingEditorText().then(() => runAttachmentMaintenance(request)).catch(() => undefined);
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

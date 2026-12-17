import { useEffect, useState } from 'react';

import { ATTACHMENT_DELETE_BATCH, type AttachmentFileEntry, type UnreferencedAttachment } from '../../../../lib/platform/attachmentMaintenanceContract';
import { runAttachmentMaintenance } from '../../../shared/platform/attachments/attachmentMaintenance';

export type AttachmentCleanupLoad =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; unreferenced: UnreferencedAttachment[] };

export interface AttachmentDeleteProgress { done: number; total: number }
export interface AttachmentDeleteOutcome { deleted: number; kept: number; failed: number; stopped: boolean }

/** Another writer can commit between reading references and the check; that batch is read again, not given up. */
const BATCH_ATTEMPTS = 3;

/**
 * Text typed in the editor reaches the database after a short delay. References are read from the database,
 * so an image pasted a moment ago must be written first or it would be listed as unused.
 */
async function writePendingEditorText() {
  const flush = (window as Window & { __folioleFlushPendingEditorDraftBeforeClose?: () => Promise<boolean> })
    .__folioleFlushPendingEditorDraftBeforeClose;
  if (await flush?.() === false) throw new Error('attachment_cleanup_editor_unsaved');
}

async function deleteBatch(storageKeys: string[]) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await writePendingEditorText();
      const result = await runAttachmentMaintenance({ action: 'delete-files', storageKeys });
      if (!result) throw new Error('attachment_maintenance_unavailable');
      return result;
    } catch (error) {
      if (attempt >= BATCH_ATTEMPTS) throw error;
    }
  }
}

/**
 * Deletes in batches, each one its own request: the main process rereads references for every batch, so a
 * file a topic starts using during a long deletion is kept, and the window stays responsive between batches.
 */
export async function deleteUnreferencedFiles(storageKeys: readonly string[],
  onProgress: (progress: AttachmentDeleteProgress) => void, signal: AbortSignal): Promise<AttachmentDeleteOutcome> {
  const outcome: AttachmentDeleteOutcome = { deleted: 0, kept: 0, failed: 0, stopped: false };
  for (let offset = 0; offset < storageKeys.length; offset += ATTACHMENT_DELETE_BATCH) {
    if (signal.aborted) return { ...outcome, stopped: true };
    const batch = storageKeys.slice(offset, offset + ATTACHMENT_DELETE_BATCH);
    try {
      const result = await deleteBatch(batch);
      outcome.deleted += result.deleted.length;
      outcome.kept += result.kept.length;
    } catch {
      outcome.failed += storageKeys.length - offset;
      return outcome;
    }
    onProgress({ done: Math.min(offset + batch.length, storageKeys.length), total: storageKeys.length });
  }
  return outcome;
}

/** Lists files no topic uses after writing pending editor text; reload after a deletion. */
export function useAttachmentCleanup() {
  const [load, setLoad] = useState<AttachmentCleanupLoad>({ status: 'loading' });
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    let current = true;
    writePendingEditorText()
      .then(() => runAttachmentMaintenance({ action: 'unreferenced' }))
      .then((status) => {
        if (!current) return;
        setLoad(status?.unreferenced ? { status: 'ready', unreferenced: status.unreferenced } : { status: 'failed' });
      })
      .catch(() => { if (current) setLoad({ status: 'failed' }); });
    return () => { current = false; };
  }, [generation]);
  return { load, reload: () => setGeneration((value) => value + 1) };
}

export function cleanupBytes(files: readonly AttachmentFileEntry[]) {
  return files.reduce((sum, file) => sum + file.sizeBytes, 0);
}

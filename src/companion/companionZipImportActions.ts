import { completeFolderAttachmentCopy } from '../../lib/core/database/companionFolderAttachmentWork';
import { recordFramedSyncResourceAvailability } from '../../lib/core/database/framedSyncResourceAvailability';
import { invalidateAttachmentResourceResolution } from '../shared/platform/attachmentResources';
import { publishCompanionImportedFiles } from '../shared/platform/companion/runtime/companionFileImportPublication';
import { runCompanionHistoryMutation } from '../shared/platform/companion/runtime/companionFlowHistory';
import { persistCompanionImportedTextWithDb } from '../shared/platform/companion/runtime/companionImportedText';
import type { getIosCompanionDatabaseOwner } from '../shared/platform/companion/runtime/iosCompanionDatabaseBootstrap';
import type { SelectedImportFile } from '../shared/platform/import/selectedImportFile';
import { prepareSelectedZipImport, SelectedZipImportError, type SelectedZipImport } from '../shared/platform/import/selectedZipImport';

import { assertCaptureParentAvailable, getCompanionCaptureTextErrorCode } from './companionCaptureTextActions';
import type { ImportedFileOutcome } from './companionFileImportActions';

type DatabaseOwner = ReturnType<typeof getIosCompanionDatabaseOwner>;

/** Images are published first; every topic of the package then commits in one transaction. */
export async function importSelectedZipFile(file: SelectedImportFile, parentNodeId: string,
  owner: DatabaseOwner, signal: AbortSignal | undefined,
  currentOwner: () => DatabaseOwner): Promise<ImportedFileOutcome> {
  let nodeId: string | null = null;
  let prepared: SelectedZipImport | null = null;
  const outcome = () => ({ nodeId: nodeId!,
    ...(prepared!.skippedImages.length ? { skippedImages: prepared!.skippedImages, importWarning: 'images' as const }
      : prepared!.notes.some(note => note.prepared.degradedReason) ? { importWarning: 'conversion' as const } : {}) });
  try {
    const zip = prepared = await prepareSelectedZipImport(file, signal);
    const commit = () => runCompanionHistoryMutation(async db => {
      signal?.throwIfAborted();
      if (owner !== currentOwner()) throw new Error('Import library changed.');
      await assertCaptureParentAvailable(db, parentNodeId);
      let first: Awaited<ReturnType<typeof persistCompanionImportedTextWithDb>> | null = null;
      for (const note of zip.notes) {
        const imported = await persistCompanionImportedTextWithDb(db, note.prepared, parentNodeId, note.resources);
        first ??= imported;
      }
      for (const resource of zip.files) {
        invalidateAttachmentResourceResolution(resource.storageKey);
        await recordFramedSyncResourceAvailability(db, [resource.storageKey.slice(0, 64)], true);
        await completeFolderAttachmentCopy(db, resource.storageKey);
      }
      signal?.throwIfAborted();
      return first!;
    }, { kind: 'full' }, node => { nodeId = node.id; });
    nodeId = (await publishCompanionImportedFiles(zip.files, commit, owner, signal)).id;
    return outcome();
  } catch (error) {
    if (nodeId) return { ...outcome(), interrupted: true };
    if (error instanceof SelectedZipImportError) return { error: error.code };
    return { error: getCompanionCaptureTextErrorCode(error) ?? 'save-failed' };
  }
}

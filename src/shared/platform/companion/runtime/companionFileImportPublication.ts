import { recordFramedSyncResourceAvailability } from '../../../../../lib/core/database/framedSyncResourceAvailability';
import { ATTACHMENT_BLOCK_BYTES } from '../../../../../lib/core/sync/attachmentBlockReceiver';
import { createAttachmentReceiveSession } from '../../../../../lib/core/sync/attachmentReceiveSession';
import { companionFolderAttachmentRecorder } from '../folderBackup/companionFolderAttachmentRecorder';
import { createCompanionAttachmentFiles } from '../sync/framed/companionAttachmentFiles';
import { currentCompanionRequestSyncDatabaseHost } from '../sync/framed/companionRequestSyncDatabaseHost';

import { companionFramedFileOwner } from './companionFramedPayloadBudget';
import { getIosCompanionDatabaseOwner } from './iosCompanionDatabaseBootstrap';

export type CompanionImportedFileSource = { storageKey: string; bytes: Uint8Array }
  | { storageKey: string; byteLength: number; read(): Promise<Uint8Array> };

/** Reuse the library's verified attachment receiver, retaining its lease through the database commit. */
export async function publishCompanionImportedFile<T>(source: CompanionImportedFileSource,
  commit: () => Promise<T>, owner: ReturnType<typeof getIosCompanionDatabaseOwner>, signal?: AbortSignal): Promise<T> {
  const db = await currentCompanionRequestSyncDatabaseHost();
  if (owner !== getIosCompanionDatabaseOwner()) throw new Error('Import library changed.');
  const files = createCompanionAttachmentFiles(companionFramedFileOwner(owner),
    (hash, available) => db.write(port => recordFramedSyncResourceAvailability(port, [hash], available)),
    companionFolderAttachmentRecorder(db).prepare);
  const committed: { result?: T } = {};
  const session = createAttachmentReceiveSession(files, { shouldYield: () => false, ...(signal ? { signal } : {}) },
    async () => {
      committed.result = await commit();
    }, () => {});
  const byteLength = 'bytes' in source ? source.bytes.length : source.byteLength;
  const resource = { storageKey: source.storageKey, byteLength };
  const hash = source.storageKey.slice(0, 64);
  try {
    let offset = 0;
    let loaded: Uint8Array | null = null;
    while (offset < byteLength) {
      signal?.throwIfAborted();
      const start = offset;
      const result = await session.receiveWindow(resource, start, async () => {
        if (!start) await files.truncate(hash, 0);
        loaded ??= 'bytes' in source ? source.bytes : await source.read();
        if (loaded.length !== byteLength) throw new Error('Import file changed while being read.');
        let blocks = 0;
        for (; blocks < 64 && offset < byteLength; blocks++) {
          signal?.throwIfAborted();
          const bytes = loaded.subarray(offset, offset + ATTACHMENT_BLOCK_BYTES);
          await files.append(hash, offset, bytes);
          offset += bytes.length;
        }
        // Later files are published inside this lease; do not hold every image until the commit.
        if (offset >= byteLength) loaded = null;
        return { offset, blocks, pending: false };
      });
      offset = result.offset;
    }
    await session.settled(source.storageKey);
    if (!('result' in committed)) throw new Error('File import was not committed.');
    return committed.result as T;
  } finally { await session.close(); }
}

/** Acquire resources in canonical order, keeping each lease until the entire book commits. */
export async function publishCompanionImportedFiles<T>(sources: CompanionImportedFileSource[],
  commit: () => Promise<T>, owner: ReturnType<typeof getIosCompanionDatabaseOwner>, signal?: AbortSignal): Promise<T> {
  const ordered = [...new Map(sources.map(source => [source.storageKey, source])).values()]
    .sort((left, right) => left.storageKey.localeCompare(right.storageKey));
  const publish = (index: number): Promise<T> => index === ordered.length ? commit()
    : publishCompanionImportedFile(ordered[index]!, () => publish(index + 1), owner, signal);
  return publish(0);
}

import type { NativeExternalSearchFolder } from '../../lib/platform/nativeStorageContract.js';

import { runWithDatabaseConnectionOwner } from './connection.js';
import { markExternalDocumentsMissing, upsertExternalDocuments } from './externalDocuments.js';
import type { ExternalSearchWorkContext, ScannedDocument } from './externalSearchCacheSupport.js';

const EXTERNAL_SEARCH_DOCUMENT_CHUNK_SIZE = 25;

const yieldToEventLoop = () => new Promise<void>((resolve) => setImmediate(resolve));

function toChunks<T>(items: T[], size: number) {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) chunks.push(items.slice(index, index + size));
  return chunks;
}

/**
 * Writes a folder's changed documents into the library in short transactions of whole documents,
 * releasing the database and the event loop between them. An interrupted run is picked up again by the
 * next refresh, which compares files against whatever was written.
 */
export async function commitExternalDocumentChunks(input: {
  assertFolderConfigured: () => void;
  context?: ExternalSearchWorkContext;
  deletedRelativePaths: string[];
  documentChunkSize?: number;
  documents: ScannedDocument[];
  folder: NativeExternalSearchFolder;
  indexedAt: string;
}) {
  const size = input.documentChunkSize ?? EXTERNAL_SEARCH_DOCUMENT_CHUNK_SIZE;
  const writes = [
    ...toChunks(input.documents, size).map((chunk) => ({ count: chunk.length, kind: 'upsert', run: () =>
      upsertExternalDocuments(input.folder, chunk, input.indexedAt) })),
    ...toChunks(input.deletedRelativePaths, size).map((chunk) => ({ count: chunk.length, kind: 'delete', run: () =>
      markExternalDocumentsMissing(chunk.map((relativePath) => ({ relativePath })), input.folder.id, input.indexedAt) }))
  ];
  const total = input.documents.length + input.deletedRelativePaths.length;
  let completed = 0;
  for (const write of writes) {
    await runWithDatabaseConnectionOwner(() => {
      input.assertFolderConfigured();
      write.run();
    });
    completed += write.count;
    input.context?.progress?.({ completed, message: `wrote external search ${write.kind} chunk`, total, unit: 'document' });
    await (input.context?.yieldIfNeeded ?? yieldToEventLoop)();
  }
}

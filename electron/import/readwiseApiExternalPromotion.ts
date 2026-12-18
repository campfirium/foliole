import { createHash } from 'node:crypto';

import { normalizeReaderDocument } from '../../lib/core/readwise/readwiseApiContract.js';
import {
  prepareReadwiseApiDocuments,
  type PreparedReadwiseApiDocument
} from '../../lib/core/readwise/readwiseApiImport.js';
import type { NativeTextImportResult } from '../../lib/platform/nativeImportContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadReadwiseApiExternalReference } from '../database/readwiseApiExternalDocuments.js';
import {
  loadReadwiseApiImportSource,
  readwiseApiOverlapBoundary
} from '../database/readwiseApiImportState.js';

import { loadImportManagerSettings } from './importManagerSettings.js';
import { commitReadwiseApiDocument } from './readwiseApiDocumentCommit.js';
import { fetchReadwiseDocumentExportHighlights } from './readwiseApiDocumentExportHighlights.js';
import {
  createReadwiseApiRequest,
  READWISE_READER_LIST_URL,
  type ReadwiseApiFetchDependencies
} from './readwiseApiImportFetch.js';

/** Network requests stay outside the database owner; only the local reads and writes take it. */
export async function promoteReadwiseApiExternalDocument(
  documentId: string,
  dependencies: ReadwiseApiFetchDependencies = {}
): Promise<NativeTextImportResult | null> {
  const reference = await runWithDatabaseConnectionOwner(() => loadReadwiseApiExternalReference(documentId));
  if (!reference) return null;
  const connectionRef = reference.connection_ref;
  const document = await fetchDocument(connectionRef, reference.remote_document_id, dependencies);
  const importedAt = new Date().toISOString();
  const { before, config } = await runWithDatabaseConnectionOwner(() => ({
    before: loadReadwiseApiImportSource(connectionRef, document.id),
    config: loadImportManagerSettings().readwiseReaderConfig
  }));
  const result = await commitReadwiseApiDocument({
    config,
    connectionRef,
    dependencies,
    destination: 'inbox',
    document
  });
  const source = await runWithDatabaseConnectionOwner(() => loadReadwiseApiImportSource(connectionRef, document.id));
  if (result.status !== 'imported' || !source?.nodeId) return null;
  return {
    content_fingerprint: sha256(document.body),
    degraded_reason: null,
    duplicate_semantic: before ? 'updated' : 'new',
    failure_reason: null,
    import_id: `readwise-api:${connectionRef}:${document.id}`,
    imported_at: importedAt,
    node_id: source.nodeId,
    provider: 'desktop_text_file',
    result_status: 'imported',
    source_fingerprint: source.sourceFingerprint,
    source_kind: 'html',
    source_locator: `readwise://document/${encodeURIComponent(document.id)}`,
    source_name: `${document.title}.html`
  };
}

/** Sync rounds drop their staged download, so the document and its highlights are read from Readwise again. */
async function fetchDocument(
  connectionRef: string,
  remoteDocumentId: string,
  dependencies: ReadwiseApiFetchDependencies
): Promise<PreparedReadwiseApiDocument> {
  const request = await runWithDatabaseConnectionOwner(() =>
    createReadwiseApiRequest(dependencies, connectionRef));
  const url = new URL(READWISE_READER_LIST_URL);
  url.searchParams.set('id', remoteDocumentId);
  url.searchParams.set('withHtmlContent', 'true');
  url.searchParams.set('withRawSourceUrl', 'true');
  const payload = await request(url);
  const remote = (Array.isArray(payload.results) ? payload.results : [])
    .map(normalizeReaderDocument).find((item) => item?.id === remoteDocumentId) ?? null;
  const prepared = remote ? prepareReadwiseApiDocuments([remote], [])[0] : null;
  if (!prepared) throw new Error('readwise_import_source_missing');
  const annotations = await fetchReadwiseDocumentExportHighlights({
    cancelledError: 'readwise_import_cancelled',
    connectionRef,
    dependencies,
    documentId: remoteDocumentId,
    errorPrefix: 'readwise_import',
    // A highlight cannot be older than the document it marks.
    updatedAfter: prepared.createdAt ? readwiseApiOverlapBoundary(prepared.createdAt) : null
  });
  return { ...prepared, annotations };
}

function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

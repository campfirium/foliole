import { normalizeExportBook } from '../../lib/core/readwise/readwiseApiContract.js';
import {
  prepareReadwiseExportHighlight,
  type PreparedReadwiseApiAnnotation
} from '../../lib/core/readwise/readwiseApiImport.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';

import {
  createReadwiseApiRequest,
  READWISE_EXPORT_URL,
  type ReadwiseApiFetchDependencies
} from './readwiseApiImportFetch.js';
import { createReadwiseApiPageParser } from './readwiseApiPage.js';

const MAX_EXPORT_PAGES = 250;
const EXPORT_TIMEOUT_MS = 15 * 60_000;

/** The export cannot be asked for one document, so its pages are read and only that document's highlights kept. */
export async function fetchReadwiseDocumentExportHighlights(input: {
  cancelledError: string;
  connectionRef: string;
  dependencies: ReadwiseApiFetchDependencies;
  documentId: string;
  errorPrefix: string;
  updatedAfter: string | null;
}) {
  const { dependencies, errorPrefix } = input;
  const timeout = AbortSignal.timeout(EXPORT_TIMEOUT_MS);
  const signal = dependencies.signal ? AbortSignal.any([dependencies.signal, timeout]) : timeout;
  const request = await runWithDatabaseConnectionOwner(() =>
    createReadwiseApiRequest({ ...dependencies, signal }, input.connectionRef));
  const annotations = new Map<string, PreparedReadwiseApiAnnotation>();
  const parse = createReadwiseApiPageParser();
  let cursor: string | null = null;
  try {
    for (let page = 0; page < MAX_EXPORT_PAGES; page += 1) {
      const url = new URL(READWISE_EXPORT_URL);
      if (input.updatedAfter) url.searchParams.set('updatedAfter', input.updatedAfter);
      if (cursor) url.searchParams.set('pageCursor', cursor);
      const response = await request(url);
      signal.throwIfAborted();
      const parsed = parse(response);
      collectHighlights(annotations, parsed.results, input.documentId, errorPrefix);
      cursor = parsed.cursor;
      if (cursor === null) return [...annotations.values()];
    }
  } catch (error) {
    if (timeout.aborted) throw new Error(`${errorPrefix}_export_timed_out`, { cause: error });
    if (dependencies.signal?.aborted) throw new Error(input.cancelledError, { cause: error });
    throw error;
  }
  throw new Error(`${errorPrefix}_export_page_limit`);
}

function collectHighlights(
  annotations: Map<string, PreparedReadwiseApiAnnotation>,
  results: unknown[],
  documentId: string,
  errorPrefix: string
) {
  for (const result of results) {
    if (!result || typeof result !== 'object') continue;
    const row = result as Record<string, unknown>;
    if (row.source !== 'reader' || row.external_id !== documentId || row.is_deleted === true) continue;
    const book = normalizeExportBook(row);
    if (!book || !Array.isArray(row.highlights) || book.highlights.length !== row.highlights.length) {
      throw new Error(`${errorPrefix}_export_highlights_invalid`);
    }
    for (const highlight of book.highlights) {
      const annotation = prepareReadwiseExportHighlight(highlight, documentId);
      if (annotation) keepLatestHighlight(annotations, annotation, errorPrefix);
    }
  }
}

function keepLatestHighlight(
  annotations: Map<string, PreparedReadwiseApiAnnotation>,
  annotation: PreparedReadwiseApiAnnotation,
  errorPrefix: string
) {
  const previous = annotations.get(annotation.remoteId);
  if (!previous) {
    annotations.set(annotation.remoteId, annotation);
    return;
  }
  const previousTime = Date.parse(previous.updatedAt ?? '');
  const nextTime = Date.parse(annotation.updatedAt ?? '');
  if (nextTime > previousTime || (Number.isNaN(previousTime) && Number.isFinite(nextTime))) {
    annotations.set(annotation.remoteId, annotation);
  } else if (!(nextTime < previousTime) && previous.contentHash !== annotation.contentHash) {
    throw new Error(`${errorPrefix}_export_highlight_conflict`);
  }
}

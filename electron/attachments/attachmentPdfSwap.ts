import fs from 'node:fs/promises';

import { FRAMED_SYNC_RESOURCE_AVAILABILITY_SQL } from '../../lib/core/database/framedSyncResourceAvailability.js';
import { enqueuePdfSearchInvalidationForAttachmentIds } from '../../lib/core/database/searchIndexInvalidations.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadNodeResourceReferences, replaceNodePdfResourceReference } from '../database/nodeResources.js';
import { enqueuePdfAttachmentIndexing, markPdfAttachmentIndexPending } from '../database/pdfIndexing.js';
import { readPdfIndexState, updatePdfIndexStatus } from '../database/pdfIndexState.js';

import { resolveAttachmentFileForSync } from './resourceResolver.js';

export function currentPdfReference(nodeId: string) {
  return loadNodeResourceReferences(nodeId).find(
    (reference) => reference.role === 'reference' && reference.storage_key.endsWith('.pdf')
  ) ?? null;
}

/** The compressed file keeps every page and page size, so the old page text is still right for it. */
function carryPageText(fromId: string, toId: string) {
  const { driver } = openDatabaseConnection();
  if (readPdfIndexState(fromId)?.status !== 'ready') {
    markPdfAttachmentIndexPending(toId);
    enqueuePdfAttachmentIndexing(toId);
    return;
  }
  driver.transaction(() => {
    driver.execute('DELETE FROM pdf_page_text WHERE attachment_id = ?', [toId]);
    driver.execute(`INSERT INTO pdf_page_text (attachment_id, page, text, page_width, page_height)
      SELECT ?, page, text, page_width, page_height FROM pdf_page_text WHERE attachment_id = ?`, [toId, fromId]);
    enqueuePdfSearchInvalidationForAttachmentIds(driver, [toId]);
  });
  updatePdfIndexStatus({ attachmentId: toId, error: null, indexedAt: new Date().toISOString(), status: 'ready' });
}

/** A replacement may be a different document, so its own page text is indexed instead of carried over. */
function indexOwnPageText(toId: string) {
  if (readPdfIndexState(toId)?.status === 'ready') return;
  markPdfAttachmentIndexPending(toId);
  enqueuePdfAttachmentIndexing(toId);
}

export function swapPdfReference(
  nodeId: string,
  fromKey: string,
  toKey: string,
  originalName: string | null,
  pageText: 'carry' | 'reindex' = 'carry'
) {
  const reference = currentPdfReference(nodeId);
  if (reference?.storage_key !== fromKey) return false;
  replaceNodePdfResourceReference(nodeId, {
    original_name: originalName ?? reference.original_name,
    role: 'reference',
    storage_key: toKey
  });
  if (pageText === 'carry') carryPageText(fromKey.slice(0, 64), toKey.slice(0, 64));
  else indexOwnPageText(toKey.slice(0, 64));
  return true;
}

function isStorageKeyReferencedByAnyNode(storageKey: string) {
  return Boolean(openDatabaseConnection().driver.queryOne(
    `SELECT 1 FROM nodes, json_each(nodes.resource_references) resource
     WHERE instr(nodes.resource_references, ?) > 0
       AND json_extract(resource.value, '$.storage_key') = ?
     LIMIT 1`,
    [storageKey, storageKey]
  ));
}

export async function deleteUnreferencedAttachment(storageKey: string) {
  const stillReferenced = await runWithDatabaseConnectionOwner(() => isStorageKeyReferencedByAnyNode(storageKey));
  if (stillReferenced) return false;
  const resolved = resolveAttachmentFileForSync(storageKey);
  if (resolved.status === 'ready') {
    await fs.rm(resolved.filePath, { force: true }).catch(() => {});
  }
  await runWithDatabaseConnectionOwner(() => {
    openDatabaseConnection().driver.execute(FRAMED_SYNC_RESOURCE_AVAILABILITY_SQL, [storageKey.slice(0, 64), 0]);
  });
  return true;
}

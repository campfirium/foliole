import type { DatabaseDriver } from './driver.js';
import {
  claimSearchIndexInvalidations,
  completeInvalidations,
  failInvalidations,
  hasFreshSearchIndexInvalidations,
  readSearchIndexInvalidationBacklog
} from './searchIndexInvalidationQueue.js';
import { requestSearchIndexInvalidationProcessing } from './searchIndexInvalidationRuntime.js';
import { DELETE_NODE_SEARCH_PENDING_SQL, INSERT_NODE_SEARCH_PENDING_SQL } from './searchPendingState.js';
import { STORED_SOURCE_INVALIDATION_TYPES, type StoredSourceInvalidationType } from './storedSourceSearchInvalidations.js';
import { syncPdfSearchIndexForAttachmentIds, syncWorkspaceSearchIndexForNodeIds } from './workspaceSearchIndex.js';
import {
  advanceAndQueueWorkspaceSearchSourceRevision,
  advanceWorkspaceSearchSourceRevision,
  markWorkspaceSearchSourceRevisionQueued
} from './workspaceSearchSourceState.js';
import { deleteWorkspaceSearchIndexForSubtreeRootIds } from './workspaceSearchSubtreeIndex.js';

export type NodeSearchIndexInvalidationType =
  | 'attachment_pdf'
  | 'node_pdf'
  | 'node_subtree_deleted'
  | 'node_subtree_path'
  | 'node_subtree_restored'
  | 'node_workspace';

export type SearchIndexInvalidationType = NodeSearchIndexInvalidationType | StoredSourceInvalidationType;

export interface SearchIndexInvalidationRow {
  [column: string]: unknown;
  id: number;
  invalidation_type: SearchIndexInvalidationType;
  target_id: string;
}

interface SearchIndexInvalidationInput {
  targetId: string;
  type: NodeSearchIndexInvalidationType;
}

interface EnqueueSearchIndexInvalidationOptions {
  advanceSourceRevision?: boolean;
  markSourceRevisionQueued?: boolean;
  requestProcessing?: boolean;
}


function nowIso() {
  return new Date().toISOString();
}

function toUniqueInputs(inputs: SearchIndexInvalidationInput[]) {
  const seen = new Set<string>();
  return inputs.filter((input) => {
    const targetId = input.targetId.trim();
    if (!targetId) return false;
    const key = `${input.type}:${targetId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    input.targetId = targetId;
    return true;
  });
}

export function enqueueSearchIndexInvalidations(
  driver: DatabaseDriver,
  inputs: SearchIndexInvalidationInput[],
  options: EnqueueSearchIndexInvalidationOptions = {}
) {
  const uniqueInputs = toUniqueInputs(inputs);
  if (uniqueInputs.length === 0) return;
  const timestamp = nowIso();
  driver.transaction(() => {
    const retire = driver.prepare(DELETE_NODE_SEARCH_PENDING_SQL);
    const insert = driver.prepare(INSERT_NODE_SEARCH_PENDING_SQL);
    const nodeIds = new Set<string>();
    for (const input of uniqueInputs) {
      if (input.type === 'attachment_pdf') {
        driver.queryAll<{ node_id: string }>(
          'SELECT node_id FROM pdf_attachment_nodes WHERE storage_key = ?', [`${input.targetId}.pdf`]
        ).forEach((row) => nodeIds.add(row.node_id));
      } else nodeIds.add(input.targetId);
    }
    for (const nodeId of nodeIds) {
      retire.run([nodeId]);
      insert.run([nodeId, timestamp, timestamp]);
    }
  });
  if (options.advanceSourceRevision !== false && options.markSourceRevisionQueued !== false) {
    advanceAndQueueWorkspaceSearchSourceRevision(driver);
  } else if (options.advanceSourceRevision !== false) {
    advanceWorkspaceSearchSourceRevision(driver);
  } else if (options.markSourceRevisionQueued !== false) {
    markWorkspaceSearchSourceRevisionQueued(driver);
  }
  if (options.requestProcessing !== false) requestSearchIndexInvalidationProcessing();
}

export function enqueueWorkspaceSearchInvalidationForNodeIds(
  driver: DatabaseDriver,
  nodeIds: string[],
  options: EnqueueSearchIndexInvalidationOptions = {}
) {
  enqueueSearchIndexInvalidations(
    driver,
    nodeIds.map((targetId) => ({ targetId, type: 'node_workspace' })),
    options
  );
}

export function enqueueWorkspaceSearchPathInvalidationForSubtreeRootIds(
  driver: DatabaseDriver,
  nodeIds: string[],
  options: EnqueueSearchIndexInvalidationOptions = {}
) {
  enqueueSearchIndexInvalidations(
    driver,
    nodeIds.map((targetId) => ({ targetId, type: 'node_subtree_path' })),
    options
  );
}

export function enqueueWorkspaceSearchDeleteInvalidationForSubtreeRootIds(driver: DatabaseDriver, nodeIds: string[]) {
  enqueueSearchIndexInvalidations(driver, nodeIds.map((targetId) => ({ targetId, type: 'node_subtree_deleted' })));
}

export function enqueueWorkspaceSearchRestoreInvalidationForSubtreeRootIds(driver: DatabaseDriver, nodeIds: string[]) {
  enqueueSearchIndexInvalidations(driver, nodeIds.map((targetId) => ({ targetId, type: 'node_subtree_restored' })));
}

export function enqueuePdfSearchInvalidationForNodeIds(driver: DatabaseDriver, nodeIds: string[]) {
  enqueueSearchIndexInvalidations(driver, nodeIds.map((targetId) => ({ targetId, type: 'node_pdf' })));
}

export function enqueuePdfSearchInvalidationForAttachmentIds(driver: DatabaseDriver, attachmentIds: string[]) {
  enqueueSearchIndexInvalidations(driver, attachmentIds.map((targetId) => ({ targetId, type: 'attachment_pdf' })));
}

export {
  claimSearchIndexInvalidations, completeInvalidations, failInvalidations,
  hasFreshSearchIndexInvalidations, readSearchIndexInvalidationBacklog
};

/** In-process pass over workspace work only: the external index is written by the search worker alone. */
export function processSearchIndexInvalidations(driver: DatabaseDriver, limit = 500) {
  const rows = claimSearchIndexInvalidations(driver, limit, 0);
  if (rows.length === 0) return { failed: 0, processed: 0 };

  try {
    processClaimedInvalidationRows(driver, rows);
    completeInvalidations(driver, rows.map((row) => row.id));
    return { failed: 0, processed: rows.length };
  } catch (error) {
    failInvalidations(driver, rows.map((row) => row.id), error);
    return { failed: rows.length, processed: 0 };
  }
}

export function isWorkspaceInvalidationRow(row: SearchIndexInvalidationRow) {
  return !(STORED_SOURCE_INVALIDATION_TYPES as readonly string[]).includes(row.invalidation_type);
}

export function processClaimedInvalidationRows(driver: DatabaseDriver, rows: SearchIndexInvalidationRow[]) {
  const workspaceRows = rows.filter(isWorkspaceInvalidationRow);
  const attachmentIds = workspaceRows.filter((row) => row.invalidation_type === 'attachment_pdf').map((row) => row.target_id);
  for (const attachmentId of attachmentIds) {
    driver.execute('DELETE FROM search.pdf_page_map WHERE attachment_id = ?', [attachmentId]);
    driver.execute('DELETE FROM search.pdf_search WHERE attachment_id = ?', [attachmentId]);
  }
  syncPdfSearchIndexForAttachmentIds(driver, attachmentIds);
  const nodeIds = workspaceRows.filter((row) => row.invalidation_type !== 'attachment_pdf').map((row) => row.target_id);
  deleteWorkspaceSearchIndexForSubtreeRootIds(driver, nodeIds);
  syncWorkspaceSearchIndexForNodeIds(driver, nodeIds);
}

import { randomUUID } from 'node:crypto';

import { importedTitleCandidate } from '../import/importedTitleCandidate.js';
import { resolveNodeOpeningText } from '../nodes/nodeOpeningPreview.js';
import { isNodeTitleTruncated, normalizeNodeTitle } from '../nodes/nodeTitleBudget.js';

import type { DatabaseDriver } from './driver.js';
import { applyParentContentChange } from './parentContentMutation.js';
import { enqueueWorkspaceSearchInvalidationForNodeIds } from './searchIndexInvalidations.js';
import { hashTextBody } from './textBodyHash.js';

const INBOX_NODE_ID = 'special-inbox';

interface ExistingInboxRow {
  [column: string]: unknown;
  id: string;
}

interface ExistingNodeRow {
  [column: string]: unknown;
  content: string;
  created_at: string;
  deleted_at: string | null;
  id: string;
  parent_id: string | null;
}

function resolveNextImportedTitle(driver: DatabaseDriver, desiredTitle: string, reports?: string[]) {
  const base = importedTitleCandidate(desiredTitle);
  let candidate = base;
  let sequence = 1;
  while (driver.queryOne('SELECT id FROM nodes WHERE deleted_at IS NULL AND title = ?', [candidate])) {
    candidate = importedTitleCandidate(base, ++sequence);
    if (isNodeTitleTruncated(`${base} ${sequence}`)) reports?.push('Imported topic title was shortened to 100 characters.');
  }
  return candidate;
}

function reportTitleShortening(title: string, reports?: string[]) {
  if (isNodeTitleTruncated(title)) reports?.push('Imported topic title was shortened to 100 characters.');
}

function ensureInboxNode(driver: DatabaseDriver, importedAt: string) {
  const existingInbox = driver.queryOne<ExistingInboxRow>('SELECT id FROM nodes WHERE id = ?', [INBOX_NODE_ID]);
  if (existingInbox) {
    return;
  }
  driver.execute(
    `INSERT INTO nodes (
       id, parent_id, kind, priority, desired_retention, title, is_title_manual, hide_title_heading,
       content, opening_text, reveal, anchor_link, created_at, updated_at, deleted_at
     ) VALUES (?, NULL, 'folder', NULL, NULL, 'Inbox', 1, 0, '', NULL, NULL, NULL, ?, ?, NULL)`,
    [INBOX_NODE_ID, importedAt, importedAt]
  );
}

export function writeNewNode(input: {
  content: string;
  /** Leading YAML block kept apart from `content`, which is the body only. */
  frontmatter?: string | null;
  driver: DatabaseDriver;
  hideTitleHeading: boolean;
  importedAt: string;
  targetParentNodeId?: string | null;
  title: string;
  budgetFailures?: string[];
}) {
  const parentNodeId = input.targetParentNodeId || INBOX_NODE_ID;
  if (parentNodeId === INBOX_NODE_ID) {
    ensureInboxNode(input.driver, input.importedAt);
  }
  const nodeId = `node-${randomUUID()}`;
  const resolvedTitle = resolveNextImportedTitle(input.driver, input.title, input.budgetFailures);
  reportTitleShortening(input.title, input.budgetFailures);
  const body = input.content;
  const frontmatter = input.frontmatter ?? null;
  const openingText = resolveNodeOpeningText(body, resolvedTitle);
  const bodyBlobHash = hashTextBody(body);
  input.driver.execute(
    `INSERT INTO nodes (
     id, parent_id, kind, priority, desired_retention, title, is_title_manual, hide_title_heading,
     content, frontmatter, body_blob_hash, opening_text, reveal, anchor_link, created_at, updated_at, deleted_at
     ) VALUES (?, ?, 'topic', NULL, NULL, ?, 1, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, NULL)`,
    [
      nodeId,
      parentNodeId,
      resolvedTitle,
      input.hideTitleHeading ? 1 : 0,
      body,
      frontmatter,
      bodyBlobHash,
      openingText,
      input.importedAt,
      input.importedAt
    ]
  );
  enqueueWorkspaceSearchInvalidationForNodeIds(input.driver, [nodeId]);
  return nodeId;
}

export function updateExistingNode(input: {
  content: string;
  /** New YAML field; `undefined` leaves the stored field alone, `null` clears it. */
  frontmatter?: string | null;
  driver: DatabaseDriver;
  existingNode: ExistingNodeRow;
  hideTitleHeading: boolean;
  importedAt: string;
  title: string;
  budgetFailures?: string[];
}) {
  const stored = input.driver.queryOne<{ title: string }>('SELECT title FROM nodes WHERE id = ?', [input.existingNode.id]);
  const title = stored?.title === input.title ? input.title : normalizeNodeTitle(input.title);
  if (title !== input.title) reportTitleShortening(input.title, input.budgetFailures);
  input.driver.execute(
    `UPDATE nodes
     SET kind = 'topic', title = ?, is_title_manual = 1, hide_title_heading = ?, updated_at = ?, deleted_at = NULL
     WHERE id = ?`,
    [
      title,
      input.hideTitleHeading ? 1 : 0,
      input.importedAt,
      input.existingNode.id
    ]
  );
  const frontmatter = input.frontmatter;
  const storedFrontmatter = input.driver.queryOne<{ frontmatter: string | null }>(
    'SELECT frontmatter FROM nodes WHERE id = ?', [input.existingNode.id]
  )?.frontmatter ?? null;
  if (frontmatter !== undefined && storedFrontmatter !== frontmatter) {
    input.driver.execute('UPDATE nodes SET frontmatter = ?, sync_dirty = 1 WHERE id = ?', [frontmatter, input.existingNode.id]);
  }
  const contentChange = applyParentContentChange({
    driver: input.driver,
    nextContent: input.content,
    nodeId: input.existingNode.id,
    previousContent: input.existingNode.content,
    title,
    updatedAt: input.importedAt
  });
  if (!contentChange.written) {
    enqueueWorkspaceSearchInvalidationForNodeIds(input.driver, [input.existingNode.id]);
  }
  return input.existingNode.id;
}

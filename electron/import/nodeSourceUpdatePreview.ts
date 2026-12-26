import fs from 'node:fs/promises';
import path from 'node:path';

import { openDatabaseConnection } from '../database/connection.js';
import { resolveImportKind, type DirectoryImportSourceDescriptor } from '../ipc/importSourcePipeline.js';

import { loadImportManagerSettings } from './importManagerSettings.js';
import { loadPendingIncomingUpdate } from './incomingUpdates.js';
import { loadPreparedKeepImportRecord } from './keepImportPreparedRecord.js';
import type { KeepImportRuleConfig } from './keepImportService.js';
import { readSourceNode } from './nodeSourcePreviewBody.js';
import {
  normalizeComparableSourcePreviewContent,
  normalizeNodeSourcePreviewContent
} from './nodeSourceUpdatePreviewContent.js';
import { loadReadwiseApiUpdatePreview } from './readwiseApiSourceUpdatePreview.js';
import {
  clearWatchedSourceUpdate,
  readPendingWatchedSourceItem,
  watchedSourceSignature
} from './watchedSourceUpdate.js';

export { normalizeNodeSourcePreviewContent } from './nodeSourceUpdatePreviewContent.js';

export interface NodeSourceUpdatePreview {
  checked_at: string;
  current_highlight_count: number;
  current_content: string;
  incoming_update_id?: string;
  kind?: 'incoming_update' | 'source_update';
  source_node_id: string;
  source_signature?: string;
  updated_highlight_count: number;
  updated_content: string;
}

function countCurrentHighlights(nodeId: string) {
  const row = openDatabaseConnection().sqlite
    .prepare(
      `SELECT COUNT(*) AS count
       FROM nodes
       WHERE parent_id = ?
         AND anchor_link IS NOT NULL
         AND deleted_at IS NULL`
    )
    .get(nodeId) as { count: number } | undefined;
  return row?.count ?? 0;
}

function loadIncomingUpdatePreview(nodeId: string): NodeSourceUpdatePreview | null {
  const incomingUpdate = loadPendingIncomingUpdate(nodeId);
  if (!incomingUpdate) {
    return null;
  }
  const sourceNode = readSourceNode(nodeId);
  if (!sourceNode) {
    return null;
  }
  return {
    checked_at: incomingUpdate.updatedAt,
    current_highlight_count: countCurrentHighlights(sourceNode.id),
    current_content: normalizeNodeSourcePreviewContent(sourceNode.content),
    incoming_update_id: incomingUpdate.id,
    kind: 'incoming_update',
    source_node_id: sourceNode.id,
    updated_highlight_count: 0,
    updated_content: normalizeNodeSourcePreviewContent(incomingUpdate.updatedContent)
  };
}

function resolveRuleConfig(ruleId: string) {
  const settings = loadImportManagerSettings();
  const genericRule = settings.sources.find((entry) => entry.id === ruleId);
  if (!genericRule?.primaryPath.trim()) {
    return null;
  }
  return {
    config: {
      directoryPath: genericRule.primaryPath.trim(),
      highlightPolicy: genericRule.highlightMode === 'merged' ? 'adopt' : 'reference_only',
      ruleId,
      sourceType: 'generic'
    } satisfies KeepImportRuleConfig,
    primaryPath: genericRule.primaryPath.trim()
  };
}

async function buildSourceDescriptor(primaryPath: string, sourcePath: string): Promise<DirectoryImportSourceDescriptor | null> {
  const filePath = path.isAbsolute(sourcePath) ? sourcePath : path.join(primaryPath, sourcePath);
  try {
    const stats = await fs.stat(filePath);
    const kind = resolveImportKind(filePath);
    return {
      adapterId: kind === 'html' ? 'html_directory' : kind === 'text' ? 'text_directory' : 'markdown_directory',
      filePath,
      kind,
      mtimeMs: stats.mtimeMs,
      sizeBytes: stats.size,
      sourceName: path.isAbsolute(sourcePath) ? path.basename(sourcePath) : sourcePath
    };
  } catch {
    return null;
  }
}

async function loadDirectorySourceUpdatePreview(nodeId: string): Promise<NodeSourceUpdatePreview | null> {
  const keepImportItem = readPendingWatchedSourceItem(nodeId);
  if (!keepImportItem) {
    return null;
  }
  const sourceNode = readSourceNode(nodeId);
  if (!sourceNode) {
    return null;
  }
  const rule = resolveRuleConfig(keepImportItem.rule_id);
  if (!rule) {
    return null;
  }
  const source = await buildSourceDescriptor(rule.primaryPath, keepImportItem.source_path);
  if (!source) {
    return null;
  }

  const checkedAt = new Date().toISOString();
  const prepared = await loadPreparedKeepImportRecord(rule.config, source, checkedAt);
  const comparableCurrentContent = normalizeComparableSourcePreviewContent(sourceNode.content);
  const comparablePreparedContent = normalizeComparableSourcePreviewContent(prepared.content);
  if (comparableCurrentContent === comparablePreparedContent) {
    // The topic already matches the file, so this change is answered.
    clearWatchedSourceUpdate(nodeId, watchedSourceSignature(keepImportItem));
    return null;
  }

  return {
    checked_at: checkedAt,
    current_highlight_count: countCurrentHighlights(sourceNode.id),
    current_content: normalizeNodeSourcePreviewContent(sourceNode.content),
    kind: 'source_update',
    source_node_id: sourceNode.id,
    source_signature: watchedSourceSignature(keepImportItem),
    updated_highlight_count: prepared.matchedHighlights?.length ?? 0,
    updated_content: normalizeNodeSourcePreviewContent(prepared.content)
  };
}

export async function loadNodeSourceUpdatePreview(nodeId: string): Promise<NodeSourceUpdatePreview | null> {
  const incomingPreview = loadIncomingUpdatePreview(nodeId);
  if (incomingPreview) {
    return incomingPreview;
  }
  const readwiseApiPreview = loadReadwiseApiUpdatePreview(nodeId);
  if (readwiseApiPreview) {
    return readwiseApiPreview;
  }
  return loadDirectorySourceUpdatePreview(nodeId);
}

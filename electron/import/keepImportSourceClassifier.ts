import { buildImportedHighlightPreviewFromMatches } from '../../lib/core/import/importedHighlightPreview.js';
import { resolveNodeOpeningText } from '../../lib/core/nodes/nodeOpeningPreview.js';
import type { NativeKeepImportPreviewResult } from '../../lib/platform/nativeKeepImportContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { readKeepImportItem, readKeepImportNodeState } from '../database/keepImportItems.js';
import type { DirectoryImportSourceDescriptor } from '../ipc/importSourcePipeline.js';

import { loadPreparedKeepImportRecord, resolveKeepImportSourceSignature } from './keepImportPreparedRecord.js';
import type { KeepImportRuleConfig } from './keepImportService.js';
import { hasHighlightSourceChanged, hasPrimarySourceChanged } from './keepImportSourceSignature.js';

type KeepImportPreviewStatus = NativeKeepImportPreviewResult['entries'][number]['status'];

export interface KeepImportPreviewEntry {
  contentPreview: string | null;
  detectedHighlightCount: number;
  detail: string | null;
  highlightSamples: NativeKeepImportPreviewResult['entries'][number]['highlight_samples'];
  sourcePath: string;
  status: KeepImportPreviewStatus;
}

export function isBlockedByDeletedNode(ruleId: string, sourcePath: string) {
  const existingItem = readKeepImportItem(ruleId, sourcePath);
  if (!existingItem?.last_node_id) {
    return { deleted: false, existingItem };
  }
  const nodeState = readKeepImportNodeState(existingItem.last_node_id);
  return {
    deleted: !nodeState || nodeState.deleted_at !== null,
    existingItem
  };
}

async function resolveSourceState(config: KeepImportRuleConfig, source: DirectoryImportSourceDescriptor) {
  const sourceSignature = await resolveKeepImportSourceSignature(config, source);
  const { deleted, existingItem } = await runWithDatabaseConnectionOwner(() =>
    isBlockedByDeletedNode(config.ruleId, source.sourceName));
  const notImported = !existingItem?.last_node_id &&
    (existingItem?.last_status === 'discovered' || existingItem?.last_status === 'failed');
  const primaryChanged = hasPrimarySourceChanged(existingItem, sourceSignature);
  const tracksHighlightSidecar = config.sourceType === 'readwise' || config.highlightMode === 'split';
  const highlightChanged = tracksHighlightSidecar ? hasHighlightSourceChanged(existingItem, sourceSignature) : false;
  const status: KeepImportPreviewStatus =
    existingItem && !notImported && !deleted && !primaryChanged && !highlightChanged
      ? 'unchanged'
      : deleted
        ? 'blocked_deleted'
        : !existingItem || notImported
          ? 'new'
          : 'updated';
  const detail =
    status === 'unchanged'
      ? 'This document is already imported and has no file changes.'
      : status === 'blocked_deleted'
        ? 'This source was deleted in Foliole and will stay blocked until you import it again manually.'
        : status === 'new'
          ? 'New file will be imported when enabled.'
          : highlightChanged && !primaryChanged
            ? 'Highlight file changed and will refresh highlight updates.'
            : 'Content file changed and will be refreshed when enabled.';
  return { detail, existingItem, status };
}

async function readSourcePreview(
  config: KeepImportRuleConfig,
  source: DirectoryImportSourceDescriptor,
  state: Awaited<ReturnType<typeof resolveSourceState>>
): Promise<KeepImportPreviewEntry> {
  const sourcePath = source.sourceName;
  try {
    const prepared = await loadPreparedKeepImportRecord(config, source, new Date().toISOString());
    const highlightPreview = buildImportedHighlightPreviewFromMatches({
      content: prepared.content,
      ...(prepared.matchedHighlights === undefined ? {} : { matchedHighlights: prepared.matchedHighlights }),
      ...(prepared.unmatchedHighlights === undefined ? {} : { unmatchedHighlights: prepared.unmatchedHighlights }),
      sourceName: sourcePath
    });
    return {
      contentPreview: resolveNodeOpeningText(prepared.content, prepared.nodeTitle),
      detectedHighlightCount: highlightPreview.detectedHighlightCount,
      detail: state.detail,
      highlightSamples: highlightPreview.samples,
      sourcePath,
      status: state.status
    };
  } catch (error) {
    return {
      contentPreview: null,
      detectedHighlightCount: 0,
      detail: error instanceof Error ? error.message : 'Unable to read this file during preview.',
      highlightSamples: [],
      sourcePath,
      status: 'failed'
    };
  }
}

export async function classifySource(
  config: KeepImportRuleConfig,
  source: DirectoryImportSourceDescriptor
): Promise<KeepImportPreviewEntry> {
  return readSourcePreview(config, source, await resolveSourceState(config, source));
}

// A run needs only status and detail, so an already settled source is judged from file
// metadata alone. Readwise still reads its files to pick a destination, delete mode must
// not trash a file it could not read, and a recorded failure keeps being reported.
export async function classifySourceForRun(
  config: KeepImportRuleConfig,
  source: DirectoryImportSourceDescriptor,
  options: { forceTopicImport?: boolean | undefined }
): Promise<Pick<KeepImportPreviewEntry, 'detail' | 'status'>> {
  const state = await resolveSourceState(config, source);
  const settled =
    (state.status === 'unchanged' || state.status === 'blocked_deleted') &&
    state.existingItem?.last_status !== 'failed';
  if (settled && !options.forceTopicImport && config.sourceType !== 'readwise' && config.actionMode !== 'delete') {
    return state;
  }
  return readSourcePreview(config, source, state);
}

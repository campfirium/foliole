import type { BrowserWindow } from 'electron';

import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import {
  loadHighlightImportActionState, pickHighlightImportSource, previewHighlightImport, runHighlightImport
} from '../import/highlightImportSession.js';
import { releaseHighlightImportSource } from '../import/highlightImportSource.js';

import { asString } from './commandParsers.js';
import type { InvokeRequest } from './contracts.js';
import { notifyWorkspaceContentChanged } from './workspaceContentChangedEvents.js';

function asBookIndex(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error('invalid book_index');
  return value;
}

export async function handleHighlightImportCommand(
  request: InvokeRequest, args: Record<string, unknown>, window: BrowserWindow | null
) {
  const nodeId = () => asString(args.node_id, 'node_id');
  const sourceId = () => asString(args.source_id, 'source_id');
  if (request.command === NATIVE_COMMANDS.loadHighlightImportActionState) return loadHighlightImportActionState(nodeId());
  if (request.command === NATIVE_COMMANDS.pickHighlightImportSource) return pickHighlightImportSource(nodeId(), window);
  if (request.command === NATIVE_COMMANDS.releaseHighlightImportSource) return releaseHighlightImportSource(sourceId());
  if (request.command === NATIVE_COMMANDS.previewHighlightImport) {
    return previewHighlightImport({ bookIndex: asBookIndex(args.book_index), nodeId: nodeId(), sourceId: sourceId() });
  }
  if (request.command !== NATIVE_COMMANDS.runHighlightImport) return undefined;
  const { changedNodeIds, result } = await runHighlightImport({
    bookIndex: asBookIndex(args.book_index),
    expectedBodyHash: asString(args.expected_body_hash, 'expected_body_hash'),
    includeUnplaced: args.include_unplaced === true,
    nodeId: nodeId(),
    sourceId: sourceId()
  });
  if (changedNodeIds.length > 0) {
    notifyWorkspaceContentChanged(null, {
      workspaceScope: { kind: 'nodes', nodeIds: changedNodeIds, structure: true }
    });
  }
  return result;
}

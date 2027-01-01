import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { loadKindleImportBooks, runKindleBookImport } from '../import/kindleBookImportSession.js';
import { listKindleLinkOriginals, loadKindleLinkActionState, previewKindleLink, runKindleLink } from '../import/kindleLinkSession.js';

import { asString } from './commandParsers.js';
import type { InvokeRequest } from './contracts.js';
import { notifyWorkspaceContentChanged } from './workspaceContentChangedEvents.js';

function asBookIndexes(value: unknown) {
  if (!Array.isArray(value) || value.length === 0 || new Set(value).size !== value.length
    || !value.every((index): index is number => Number.isSafeInteger(index) && index >= 0)) throw new Error('invalid book_indexes');
  return value;
}

function finish<T>({ changedNodeIds, result }: { changedNodeIds: string[]; result: T }) {
  if (changedNodeIds.length > 0) {
    notifyWorkspaceContentChanged(null, { workspaceScope: { kind: 'nodes', nodeIds: [...new Set(changedNodeIds)], structure: true } });
  }
  return result;
}

export async function handleKindleImportCommand(request: InvokeRequest, args: Record<string, unknown>) {
  const nodeId = () => asString(args.node_id, 'node_id');
  const originalNodeId = () => asString(args.original_node_id, 'original_node_id');
  switch (request.command) {
    case NATIVE_COMMANDS.loadKindleImportBooks: return loadKindleImportBooks(asString(args.file_path, 'file_path'));
    case NATIVE_COMMANDS.runKindleBookImport:
      return finish(await runKindleBookImport({ bookIndexes: asBookIndexes(args.book_indexes), sourceId: asString(args.source_id, 'source_id') }));
    case NATIVE_COMMANDS.loadKindleLinkActionState: return loadKindleLinkActionState(nodeId());
    case NATIVE_COMMANDS.listKindleLinkOriginals:
      return listKindleLinkOriginals({ nodeId: nodeId(), query: typeof args.query === 'string' ? args.query : '' });
    case NATIVE_COMMANDS.previewKindleLink: return previewKindleLink({ nodeId: nodeId(), originalNodeId: originalNodeId() });
    case NATIVE_COMMANDS.runKindleLink:
      return finish(await runKindleLink({ expectedBodyHash: asString(args.expected_body_hash, 'expected_body_hash'), nodeId: nodeId(),
        originalNodeId: originalNodeId() }));
    default: return undefined;
  }
}

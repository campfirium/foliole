import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

function requireInvoke() {
  const invoke = getRuntimeInvoke();
  if (!invoke) throw new Error('kindle_import_runtime_unavailable');
  return invoke;
}

export const loadRuntimeKindleImportBooks = (filePath: string) => (
  requireInvoke()(NATIVE_COMMANDS.loadKindleImportBooks, { file_path: filePath })
);

export const runRuntimeKindleBookImport = (input: { bookIndexes: number[]; sourceId: string }) => (
  requireInvoke()(NATIVE_COMMANDS.runKindleBookImport, { book_indexes: input.bookIndexes, source_id: input.sourceId })
);

export async function canLinkKindleOriginal(nodeId: string) {
  const invoke = getRuntimeInvoke();
  if (!invoke) return false;
  return (await invoke(NATIVE_COMMANDS.loadKindleLinkActionState, { node_id: nodeId }))?.available === true;
}

export const listRuntimeKindleLinkOriginals = (input: { nodeId: string; query: string }) => (
  requireInvoke()(NATIVE_COMMANDS.listKindleLinkOriginals, { node_id: input.nodeId, query: input.query })
);

export const previewRuntimeKindleLink = (input: { nodeId: string; originalNodeId: string }) => (
  requireInvoke()(NATIVE_COMMANDS.previewKindleLink, { node_id: input.nodeId, original_node_id: input.originalNodeId })
);

export const runRuntimeKindleLink = (input: { expectedBodyHash: string; nodeId: string; originalNodeId: string }) => (
  requireInvoke()(NATIVE_COMMANDS.runKindleLink, {
    expected_body_hash: input.expectedBodyHash, node_id: input.nodeId, original_node_id: input.originalNodeId
  })
);

import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

function requireInvoke() {
  const invoke = getRuntimeInvoke();
  if (!invoke) throw new Error('highlight_import_runtime_unavailable');
  return invoke;
}

export async function canImportHighlightsInto(nodeId: string) {
  const invoke = getRuntimeInvoke();
  if (!invoke) return false;
  return (await invoke(NATIVE_COMMANDS.loadHighlightImportActionState, { node_id: nodeId }))?.available === true;
}

export function pickRuntimeHighlightImportSource(nodeId: string) {
  return requireInvoke()(NATIVE_COMMANDS.pickHighlightImportSource, { node_id: nodeId });
}

export function previewRuntimeHighlightImport(input: { bookIndex: number; nodeId: string; sourceId: string }) {
  return requireInvoke()(NATIVE_COMMANDS.previewHighlightImport, {
    book_index: input.bookIndex, node_id: input.nodeId, source_id: input.sourceId
  });
}

export function runRuntimeHighlightImport(input: {
  bookIndex: number; expectedBodyHash: string; includeUnplaced: boolean; nodeId: string; sourceId: string;
}) {
  return requireInvoke()(NATIVE_COMMANDS.runHighlightImport, {
    book_index: input.bookIndex, expected_body_hash: input.expectedBodyHash, include_unplaced: input.includeUnplaced,
    node_id: input.nodeId, source_id: input.sourceId
  });
}

export async function releaseRuntimeHighlightImportSource(sourceId: string) {
  await getRuntimeInvoke()?.(NATIVE_COMMANDS.releaseHighlightImportSource, { source_id: sourceId });
}

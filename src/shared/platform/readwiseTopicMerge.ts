import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type { NativeMergeReadwiseTopicHighlightsResult } from '../../../lib/platform/nativeContract';

import { getDemoRuntimeState } from './runtime/demoRuntime';
import { getRuntimeInvoke } from './runtimeInvoke';

function isMergeResult(value: unknown): value is NativeMergeReadwiseTopicHighlightsResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const payload = value as Record<string, unknown>;
  return (
    typeof payload.node_id === 'string' &&
    typeof payload.merged_highlight_count === 'number' &&
    (payload.status === 'error' || payload.status === 'merged' || payload.status === 'noop')
  );
}

export async function mergeRuntimeReadwiseTopicHighlights(
  nodeId: string
): Promise<NativeMergeReadwiseTopicHighlightsResult | null> {
  // Demo topics never come from Readwise, so there is nothing to merge, as on desktop for a non-Readwise topic.
  if (getDemoRuntimeState().isDemo) return { node_id: nodeId, merged_highlight_count: 0, status: 'noop' };
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  const result = await runtimeInvoke(NATIVE_COMMANDS.mergeReadwiseTopicHighlights, { node_id: nodeId });
  return isMergeResult(result) ? result : null;
}

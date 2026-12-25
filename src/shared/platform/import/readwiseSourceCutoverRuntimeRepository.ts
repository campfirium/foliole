import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import type {
  NativeReadwiseSourceCutoverPreview,
  NativeReadwiseSourceCutoverResult
} from '../../../../lib/platform/nativeReadwiseSourceCutoverContract';
import { refreshRuntimeExternalSearchFolders } from '../externalSearchRuntimeRepository';
import { getRuntimeInvoke } from '../runtimeInvoke';

export async function previewReadwiseSourceCutoverInRuntime(
  options: { countUnrecognized?: boolean } = {}
): Promise<NativeReadwiseSourceCutoverPreview> {
  const invoke = getRuntimeInvoke();
  return invoke
    ? invoke(NATIVE_COMMANDS.previewReadwiseSourceCutover,
      options.countUnrecognized ? { count_unrecognized: true } : undefined)
    : { completed_count: 0, error_reason: null, phase: null, status: 'not_active_host', topic_count: 0, total_count: null };
}

export async function runReadwiseSourceCutoverInRuntime(): Promise<NativeReadwiseSourceCutoverResult> {
  const invoke = getRuntimeInvoke();
  if (!invoke) return { error_reason: 'request_failed', migrated_count: 0, status: 'failed', unmatched_count: 0 };
  const result = await invoke(NATIVE_COMMANDS.runReadwiseSourceCutover);
  // The migration writes External documents, so the sidebar's source list is stale until it is reloaded.
  await refreshRuntimeExternalSearchFolders();
  return result;
}

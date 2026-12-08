import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import type { NativeNodeOpenStateResult } from '../../../../lib/platform/nativeNodeOpenStateContract';
import { getRuntimeInvoke } from '../runtimeInvoke';
import { logRuntimeError } from '../runtimeLogging';

import { getDemoRuntimeState } from './demoRuntime';

export async function saveNodeOpenStateToRuntime(
  nodeId: string,
  lastOpenedAt: string
): Promise<NativeNodeOpenStateResult | null> {
  // The Demo keeps open times in its browser workspace snapshot, which History reads.
  if (getDemoRuntimeState().isDemo) return { nodeId, lastOpenedAt };
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) return null;
  try {
    return await runtimeInvoke(NATIVE_COMMANDS.saveNodeOpenState, { nodeId, lastOpenedAt });
  } catch (error) {
    logRuntimeError('node open state save failed', {
      area: 'persistence', action: 'save_node_open_state', fallback: 'keep_previous_last_opened',
      error, nodeId
    });
    return null;
  }
}

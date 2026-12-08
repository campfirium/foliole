import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';

import { lookupDemoNodeSourceDetails } from './demoNodeSourceDetails';
import {
  toRuntimeNodeSourceDetails,
  type RuntimeNodeSourceDetails
} from './nodeSourceRuntimePayloads';
import {
  describeInvalidNodeSourceUpdatePreview,
  toRuntimeNodeSourceUpdatePreview,
  type RuntimeNodeSourceUpdatePreview
} from './nodeSourceUpdateRuntimePayloads';
import { getDemoRuntimeState } from './runtime/demoRuntime';
import { getRuntimeInvoke } from './runtimeInvoke';
import { logRuntimeWarning } from './runtimeLogging';

export type { RuntimeNodeSourceDetails } from './nodeSourceRuntimePayloads';
export type { RuntimeNodeSourceUpdatePreview } from './nodeSourceUpdateRuntimePayloads';

export interface RuntimeIncomingUpdateActionResult {
  incomingUpdateId: string;
  nodeId: string | null;
  status: 'accepted' | 'dismissed' | 'imported_as_new' | 'unavailable';
}

export async function loadRuntimeNodeSourceDetails(nodeId: string): Promise<RuntimeNodeSourceDetails | null> {
  if (getDemoRuntimeState().isDemo) return lookupDemoNodeSourceDetails(nodeId);
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }

  try {
    const details = toRuntimeNodeSourceDetails(
      await runtimeInvoke(NATIVE_COMMANDS.loadNodeSourceDetails, {
        node_id: nodeId
      })
    );
    if (!details) {
      logRuntimeWarning('native node source payload invalid', {
        action: 'load_runtime_node_source_details',
        area: 'bridge',
        command: NATIVE_COMMANDS.loadNodeSourceDetails,
        fallback: 'return_null',
        node_id: nodeId
      });
    }
    return details;
  } catch (error) {
    logRuntimeWarning('native node source loading failed', {
      action: 'load_runtime_node_source_details',
      area: 'bridge',
      command: NATIVE_COMMANDS.loadNodeSourceDetails,
      fallback: 'return_null',
      error
    });
    return null;
  }
}

export async function loadRuntimeNodeSourceUpdatePreview(nodeId: string): Promise<RuntimeNodeSourceUpdatePreview | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }

  try {
    const payload: unknown = await runtimeInvoke(NATIVE_COMMANDS.loadNodeSourceUpdatePreview, {
      node_id: nodeId
    });
    // The host returns null when the node has no pending source update; only malformed payloads are warnings.
    if (payload === null) return null;
    const preview = toRuntimeNodeSourceUpdatePreview(payload);
    if (!preview) {
      logRuntimeWarning('native node source update payload invalid', {
        action: 'load_runtime_node_source_update_preview',
        area: 'bridge',
        command: NATIVE_COMMANDS.loadNodeSourceUpdatePreview,
        fallback: 'return_null',
        invalid_fields: describeInvalidNodeSourceUpdatePreview(payload),
        node_id: nodeId
      });
    }
    return preview;
  } catch (error) {
    logRuntimeWarning('native node source update loading failed', {
      action: 'load_runtime_node_source_update_preview',
      area: 'bridge',
      command: NATIVE_COMMANDS.loadNodeSourceUpdatePreview,
      fallback: 'return_null',
      error
    });
    return null;
  }
}

function toRuntimeIncomingUpdateActionResult(value: unknown): RuntimeIncomingUpdateActionResult | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const payload = value as Record<string, unknown>;
  if (
    typeof payload.incoming_update_id !== 'string' ||
    (payload.node_id !== null && typeof payload.node_id !== 'string') ||
    (payload.status !== 'accepted' &&
      payload.status !== 'dismissed' &&
      payload.status !== 'imported_as_new' &&
      payload.status !== 'unavailable')
  ) {
    return null;
  }
  return {
    incomingUpdateId: payload.incoming_update_id,
    nodeId: payload.node_id,
    status: payload.status
  };
}

export async function acceptRuntimeIncomingUpdate(
  incomingUpdateId: string,
  content: string
): Promise<RuntimeIncomingUpdateActionResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return toRuntimeIncomingUpdateActionResult(
    await runtimeInvoke(NATIVE_COMMANDS.acceptIncomingUpdate, {
      content,
      incoming_update_id: incomingUpdateId
    })
  );
}

export async function dismissRuntimeIncomingUpdate(incomingUpdateId: string): Promise<RuntimeIncomingUpdateActionResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return toRuntimeIncomingUpdateActionResult(
    await runtimeInvoke(NATIVE_COMMANDS.dismissIncomingUpdate, {
      incoming_update_id: incomingUpdateId
    })
  );
}

export async function importRuntimeIncomingUpdateAsNew(incomingUpdateId: string): Promise<RuntimeIncomingUpdateActionResult | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return toRuntimeIncomingUpdateActionResult(
    await runtimeInvoke(NATIVE_COMMANDS.importIncomingUpdateAsNew, {
      incoming_update_id: incomingUpdateId
    })
  );
}

import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';

import { loadDemoStoredPdfSourceDetails } from './desktop/demoStoredPdfSourceDetails';
import { lookupDemoNodeSourceDetails } from './import/demoNodeSourceDetails';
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

/** The registry covers the bundled sample PDF; an imported PDF is rebuilt from its node and the Demo attachment store. */
async function lookupDemoDirectSourceDetails(nodeId: string): Promise<RuntimeNodeSourceDetails | null> {
  const registered = lookupDemoNodeSourceDetails(nodeId);
  if (registered) return registered;
  const { useWorkspaceStore } = await import('../../store/workspaceStore');
  const node = useWorkspaceStore.getState().nodesById[nodeId];
  return node ? loadDemoStoredPdfSourceDetails(node) : null;
}

/** Like desktop, an anchored node (an excerpt) reports its direct parent's source as inherited. */
async function lookupDemoNodeSourceDetailsWithParent(nodeId: string): Promise<RuntimeNodeSourceDetails | null> {
  const direct = await lookupDemoDirectSourceDetails(nodeId);
  if (direct) return direct;
  const { useWorkspaceStore } = await import('../../store/workspaceStore');
  const node = useWorkspaceStore.getState().nodesById[nodeId];
  if (!node?.anchorLink || !node.parentNodeId) return null;
  const parent = await lookupDemoDirectSourceDetails(node.parentNodeId);
  return parent ? { ...parent, inheritedFromParent: true, sourceNodeId: node.parentNodeId } : null;
}

export async function loadRuntimeNodeSourceDetails(nodeId: string): Promise<RuntimeNodeSourceDetails | null> {
  if (getDemoRuntimeState().isDemo) return lookupDemoNodeSourceDetailsWithParent(nodeId);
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

export async function clearRuntimeWatchedSourceUpdate(nodeId: string, sourceSignature: string): Promise<void> {
  await getRuntimeInvoke()?.(NATIVE_COMMANDS.clearWatchedSourceUpdate, {
    node_id: nodeId,
    source_signature: sourceSignature
  });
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

import type { Node } from '../features/nodes/model/nodeTypes';
import type { WorkspacePersistedState } from '../store/workspaceStore';

import { getDemoTopicsForLocale } from './demoContent';
import { createDemoDiveNode } from './demoDive';
import { createDemoIndexNode } from './demoIndex';
import { DEMO_CAPTURED_VERSION, DEMO_DIVE_CAPTURED_VERSION } from './demoLocalStorage';

/**
 * Adds each preset once to a library saved before the Demo had it; a later deletion stays deleted,
 * even after the visitor also empties it from the trash.
 */
export function seedDemoPresets(state: WorkspacePersistedState, locale: string, now = new Date()): WorkspacePersistedState {
  const version = state.capturedWorkspaceVersion;
  if (version === DEMO_CAPTURED_VERSION) return state;
  const timestamp = now.toISOString();
  const dive = version === DEMO_DIVE_CAPTURED_VERSION ? null : createDemoDiveNode(getDemoTopicsForLocale(locale), timestamp);
  const diveSource = dive?.manualChildOrder?.[0];
  const presets = [
    ...(dive && diveSource && state.nodesById[diveSource] ? [dive] : []),
    createDemoIndexNode(locale, timestamp)
  ].filter((node: Node) => !state.nodesById[node.id]);
  return {
    ...state,
    capturedWorkspaceVersion: DEMO_CAPTURED_VERSION,
    nodesById: { ...state.nodesById, ...Object.fromEntries(presets.map(node => [node.id, node])) },
    nodeOrder: [...state.nodeOrder, ...presets.map(node => node.id)]
  };
}

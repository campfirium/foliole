import type { Node } from '../features/nodes/model/nodeTypes';
import type { WorkspacePersistedState } from '../store/workspaceStore';

import { getDemoTopicsForLocale } from './demoContent';
import { createDemoDiveNode } from './demoDive';
import { DEMO_GUIDES_NODE_ID } from './demoGuides';
import { createDemoIndexNode } from './demoIndex';
import { DEMO_CAPTURED_VERSION, DEMO_DIVE_CAPTURED_VERSION, DEMO_INDEX_CAPTURED_VERSION } from './demoLocalStorage';
import { createDemoPdfNode, DEMO_PDF_NODE_ID, getDemoPdfAnchorNodeId, insertDemoPdfChild, registerDemoPdfSourceDetails } from './demoPdf';

/**
 * Adds each preset once to a library saved before the Demo had it; a later deletion stays deleted,
 * even after the visitor also empties it from the trash.
 */
export function seedDemoPresets(state: WorkspacePersistedState, locale: string, now = new Date()): WorkspacePersistedState {
  const version = state.capturedWorkspaceVersion;
  registerDemoPdfSourceDetails();
  if (version === DEMO_CAPTURED_VERSION) return state;
  const timestamp = now.toISOString();
  const dive = version === DEMO_DIVE_CAPTURED_VERSION || version === DEMO_INDEX_CAPTURED_VERSION ? null : createDemoDiveNode(getDemoTopicsForLocale(locale), timestamp);
  const diveSource = dive?.manualChildOrder?.[0];
  const presets = [
    ...(dive && diveSource && state.nodesById[diveSource] ? [dive] : []),
    ...(version === DEMO_INDEX_CAPTURED_VERSION ? [] : [createDemoIndexNode(locale, timestamp)]),
    createDemoPdfNode(timestamp)
  ].filter((node: Node) => !state.nodesById[node.id]);
  const nodesById = { ...state.nodesById, ...Object.fromEntries(presets.map(node => [node.id, node])) };
  const guides = nodesById[DEMO_GUIDES_NODE_ID];
  if (guides && presets.some(node => node.id === DEMO_PDF_NODE_ID)) {
    nodesById[DEMO_GUIDES_NODE_ID] = {
      ...guides,
      manualChildOrder: insertDemoPdfChild(guides.manualChildOrder ?? [], getDemoPdfAnchorNodeId(getDemoTopicsForLocale(locale)))
    };
  }
  return {
    ...state,
    capturedWorkspaceVersion: DEMO_CAPTURED_VERSION,
    nodesById,
    nodeOrder: [...state.nodeOrder, ...presets.map(node => node.id)]
  };
}

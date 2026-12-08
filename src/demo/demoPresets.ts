import type { Node } from '../features/nodes/model/nodeTypes';
import type { WorkspacePersistedState } from '../store/workspaceStore';

import { DEFAULT_DEMO_TOPIC, getDemoTopicsForLocale, getDemoTopicNodeId } from './demoContent';
import { createDemoDiveNode } from './demoDive';
import { DEMO_GUIDES_NODE_ID, localizeDemoGuidesTitle } from './demoGuides';
import {
  DEMO_CAPTURED_VERSION,
  DEMO_DIVE_CAPTURED_VERSION,
  DEMO_INDEX_CAPTURED_VERSION,
  DEMO_PDF_CAPTURED_VERSION,
  DEMO_SAMPLES_V1_CAPTURED_VERSION,
  DEMO_SAMPLES_V2_CAPTURED_VERSION
} from './demoLocalStorage';
import {
  createDemoSampleNodes,
  DEMO_SAMPLES_NODE_ID,
  getDemoSampleChildOrder,
  localizeDemoSamplesTitle,
  registerDemoPdfSourceDetails
} from './demoPdf';

const VERSIONS_WITH_DIVE = new Set<string>([
  DEMO_DIVE_CAPTURED_VERSION,
  DEMO_INDEX_CAPTURED_VERSION,
  DEMO_PDF_CAPTURED_VERSION,
  DEMO_SAMPLES_V1_CAPTURED_VERSION,
  DEMO_SAMPLES_V2_CAPTURED_VERSION
]);

const RETIRED_RICH_GUIDE_ID = 'demo-reading-rich-content';
const RETIRED_PDF_PRIMER_ID = 'demo-pdf-primer';
const RETIRED_INDEX_ID = 'demo-index-sample';
const RETIRED_CIRCADIAN_ID = 'demo-sample-circadian-rhythm';
const RETIRED_PDF_PRIMER_TITLE = 'A short primer on incremental reading (PDF)';
const RETIRED_RICH_LOGO_ASSET = 'asset://622848b47af2c8d2f27874b3c923edf61833d221442a23a7fe4a3377fa0fd640.png';
const RETIRED_CIRCADIAN_IMAGE_ASSET = 'asset://41d7e9870e49403b1d50a8aa6ee33a45b54f55da18ab1e73d2a8d9494c26db63.png';
const RETIRED_INDEX_KEYWORDS = new Set([
  'Lücke', 'Cloze', 'रिक्त स्थान', 'クローズ', '클로즈', 'Sprawdz', 'Клоуз', '挖空', '填空'
]);

/**
 * Upgrades older browser-local Demo snapshots once: removes untouched retired built-in presets,
 * seeds missing presets (Dive and Samples), localizes untouched folder names, and keeps visitor data.
 */
export function seedDemoPresets(state: WorkspacePersistedState, locale: string, now = new Date()): WorkspacePersistedState {
  const version = state.capturedWorkspaceVersion;
  registerDemoPdfSourceDetails();
  if (version === DEMO_CAPTURED_VERSION) return state;
  const cleaned = removeUntouchedRetiredPresets(state);
  const timestamp = now.toISOString();
  const dive = version && VERSIONS_WITH_DIVE.has(version) ? null : createDemoDiveNode(getDemoTopicsForLocale(locale), timestamp);
  const diveSource = dive?.manualChildOrder?.[0];
  const presets = [
    ...(dive && diveSource && cleaned.nodesById[diveSource] ? [dive] : []),
    ...createDemoSampleNodes(timestamp, locale)
  ].filter((node: Node) => !cleaned.nodesById[node.id]);
  const nodesById = finalizeDemoFolderNodes(
    { ...cleaned.nodesById, ...Object.fromEntries(presets.map(node => [node.id, node])) },
    presets,
    locale
  );
  return {
    ...cleaned,
    capturedWorkspaceVersion: DEMO_CAPTURED_VERSION,
    nodesById,
    nodeOrder: [...cleaned.nodeOrder, ...presets.map(node => node.id)]
  };
}

function collectSafeRetiredIds(state: WorkspacePersistedState): Set<string> {
  const removable = new Set<string>();
  const allNodes = Object.values(state.nodesById);
  const hasChildren = (id: string) => allNodes.some(node => node.parentNodeId === id);
  const rich = state.nodesById[RETIRED_RICH_GUIDE_ID];
  if (rich && !hasChildren(RETIRED_RICH_GUIDE_ID) && isUntouchedRetiredRichGuide(rich)) {
    removable.add(RETIRED_RICH_GUIDE_ID);
  }
  const pdf = state.nodesById[RETIRED_PDF_PRIMER_ID];
  if (pdf && !hasChildren(RETIRED_PDF_PRIMER_ID) && pdf.title === RETIRED_PDF_PRIMER_TITLE) {
    removable.add(RETIRED_PDF_PRIMER_ID);
  }
  const index = state.nodesById[RETIRED_INDEX_ID];
  if (index && !hasChildren(RETIRED_INDEX_ID) && isUntouchedRetiredIndex(index)) {
    removable.add(RETIRED_INDEX_ID);
  }
  const circadian = state.nodesById[RETIRED_CIRCADIAN_ID];
  if (circadian && !hasChildren(RETIRED_CIRCADIAN_ID) && isUntouchedRetiredCircadian(circadian)) {
    removable.add(RETIRED_CIRCADIAN_ID);
  }
  return removable;
}

function isUntouchedRetiredRichGuide(node: Node): boolean {
  const content = typeof node.content === 'string' ? node.content : '';
  return content.includes(RETIRED_RICH_LOGO_ASSET)
    && content.includes("console.log(greet('Foliole'));")
    && !content.includes('==')
    && (node.reading?.repetitionCount ?? 0) === 0;
}

function isUntouchedRetiredCircadian(node: Node): boolean {
  const content = typeof node.content === 'string' ? node.content : '';
  return node.title === 'How Circadian Rhythm Shapes Sleep'
    && content.includes(RETIRED_CIRCADIAN_IMAGE_ASSET)
    && !content.includes('==')
    && (node.reading?.repetitionCount ?? 0) === 0;
}

function isUntouchedRetiredIndex(node: Node): boolean {
  const condition = node.virtualFilter?.conditions[0];
  return node.virtualFilter?.conditions.length === 1
    && condition?.field === 'text'
    && condition.value === node.title
    && RETIRED_INDEX_KEYWORDS.has(node.title);
}

function removeUntouchedRetiredPresets(state: WorkspacePersistedState): WorkspacePersistedState {
  const removable = collectSafeRetiredIds(state);
  if (removable.size === 0) return state;
  const nodesById: Record<string, Node> = {};
  for (const [id, node] of Object.entries(state.nodesById)) {
    if (removable.has(id)) continue;
    nodesById[id] = (id === DEMO_GUIDES_NODE_ID || id === DEMO_SAMPLES_NODE_ID) && node.manualChildOrder
      ? { ...node, manualChildOrder: node.manualChildOrder.filter(childId => !removable.has(childId)) }
      : node;
  }
  const trashedNodeDeletedAtById = Object.fromEntries(
    Object.entries(state.trashedNodeDeletedAtById).filter(([id]) => !removable.has(id))
  );
  const fallbackActiveId = DEFAULT_DEMO_TOPIC ? getDemoTopicNodeId(DEFAULT_DEMO_TOPIC) : null;
  const activeNodeId = state.activeNodeId && removable.has(state.activeNodeId)
    ? (fallbackActiveId && nodesById[fallbackActiveId] ? fallbackActiveId : null)
    : state.activeNodeId;
  return {
    ...state,
    activeNodeId,
    nodesById,
    nodeOrder: state.nodeOrder.filter(id => !removable.has(id)),
    ...(state.rendererBoundaryKeepNodeIds
      ? { rendererBoundaryKeepNodeIds: state.rendererBoundaryKeepNodeIds.filter(id => !removable.has(id)) }
      : {}),
    trashedNodeDeletedAtById,
    trashedNodeIds: state.trashedNodeIds.filter(id => !removable.has(id))
  };
}

function finalizeDemoFolderNodes(
  nodesById: Record<string, Node>,
  addedPresets: readonly Node[],
  locale: string
): Record<string, Node> {
  const next = { ...nodesById };
  const guides = next[DEMO_GUIDES_NODE_ID];
  if (guides) next[DEMO_GUIDES_NODE_ID] = localizeDemoGuidesTitle(guides, locale);
  const folder = next[DEMO_SAMPLES_NODE_ID];
  if (!folder) return next;
  const addedIds = new Set(addedPresets.map(node => node.id));
  const desired = getDemoSampleChildOrder();
  const existing = folder.manualChildOrder ?? [];
  const merged = [
    ...desired.filter(id => existing.includes(id) || addedIds.has(id)),
    ...existing.filter(id => !desired.includes(id))
  ];
  next[DEMO_SAMPLES_NODE_ID] = { ...localizeDemoSamplesTitle(folder, locale), manualChildOrder: merged };
  return next;
}

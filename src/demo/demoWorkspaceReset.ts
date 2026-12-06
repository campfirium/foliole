import { emptyBrowserDailyFlow } from '../shared/platform/runtime/browserDailyFlowState';
import { replaceBrowserWorkspace } from '../store/installBrowserWorkspace';
import { createInitialWorkspaceState, useWorkspaceStore } from '../store/workspaceStore';

import { DEMO_TOPICS_BY_LOCALE, getDemoTopicsForLocale, getDemoTopicNodeId } from './demoContent';
import { DEMO_DIVE_NODE_ID, localizeDemoDiveTitle } from './demoDive';
import { DEMO_INDEX_NODE_ID, localizeDemoIndex } from './demoIndex';
import { DEMO_CAPTURED_VERSION, DEMO_SNAPSHOT_VERSION } from './demoLocalStorage';
import { resolveDemoLocalePathSegment } from './demoRoutes';
import { createDemoWorkspaceSnapshot, renderDemoTopicMarkdown } from './demoWorkspaceSnapshot';

export function syncDemoWorkspaceSnapshotLocale(pathname = window.location.pathname) {
  const topics = getDemoTopicsForLocale(resolveDemoLocalePathSegment(pathname));
  const state = useWorkspaceStore.getState();
  const nodesById = { ...state.nodesById };
  let changed = false;
  for (const topic of topics) {
    const id = getDemoTopicNodeId(topic);
    const node = nodesById[id];
    if (!node) continue;
    const originals = Object.values(DEMO_TOPICS_BY_LOCALE).flatMap(items => items.filter(item => item.id === topic.id));
    const title = originals.some(item => item.title === node.title) ? topic.title : node.title;
    const content = originals.some(item => renderDemoTopicMarkdown(item) === node.content) ? renderDemoTopicMarkdown(topic) : node.content;
    const openingText = originals.some(item => item.summary === node.openingText) ? topic.summary : node.openingText;
    if (title === node.title && content === node.content && openingText === node.openingText) continue;
    nodesById[id] = { ...node, title, content, ...(openingText === undefined ? {} : { openingText }) };
    changed = true;
  }
  const dive = nodesById[DEMO_DIVE_NODE_ID];
  const localized = dive && localizeDemoDiveTitle(dive, topics);
  if (localized && localized !== dive) {
    nodesById[DEMO_DIVE_NODE_ID] = localized;
    changed = true;
  }
  const index = nodesById[DEMO_INDEX_NODE_ID];
  const localizedIndex = index && localizeDemoIndex(index, resolveDemoLocalePathSegment(pathname));
  if (localizedIndex && localizedIndex !== index) {
    nodesById[DEMO_INDEX_NODE_ID] = localizedIndex;
    changed = true;
  }
  if (changed) useWorkspaceStore.setState({ nodesById });
}

export function resetDemoWorkspaceSnapshot(pathname = window.location.pathname) {
  const snapshot = createDemoWorkspaceSnapshot(pathname);
  replaceBrowserWorkspace(useWorkspaceStore, window.localStorage, {
    ...createInitialWorkspaceState(),
    ...snapshot,
    browserDailyFlow: emptyBrowserDailyFlow(),
    isHydrated: true,
    workspaceHydrationError: null
  });
  window.localStorage.setItem(DEMO_SNAPSHOT_VERSION, DEMO_CAPTURED_VERSION);
}

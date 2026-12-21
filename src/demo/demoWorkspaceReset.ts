import { emptyBrowserDailyFlow } from '../shared/platform/runtime/browserDailyFlowState';
import { replaceBrowserWorkspace } from '../store/installBrowserWorkspace';
import { createInitialWorkspaceState, useWorkspaceStore } from '../store/workspaceStore';

import { getDemoTopicsForLocale } from './demoContent';
import { DEMO_DIVE_NODE_ID, localizeDemoDiveTitle } from './demoDive';
import { refreshDemoGuideText } from './demoGuideRefresh';
import { DEMO_GUIDES_NODE_ID, localizeDemoGuidesTitle } from './demoGuides';
import { DEMO_CAPTURED_VERSION, DEMO_SNAPSHOT_VERSION } from './demoLocalStorage';
import { DEMO_SAMPLES_NODE_ID, localizeDemoSamplesTitle } from './demoPdf';
import { resolveDemoLocalePathSegment } from './demoRoutes';
import { createDemoWorkspaceSnapshot } from './demoWorkspaceSnapshot';

export function syncDemoWorkspaceSnapshotLocale(pathname = window.location.pathname) {
  const locale = resolveDemoLocalePathSegment(pathname);
  const topics = getDemoTopicsForLocale(locale);
  const state = useWorkspaceStore.getState();
  const refreshed = refreshDemoGuideText(state.nodesById, locale);
  const nodesById = { ...refreshed };
  let changed = refreshed !== state.nodesById;
  const guides = nodesById[DEMO_GUIDES_NODE_ID];
  const localizedGuides = guides && localizeDemoGuidesTitle(guides, locale);
  if (localizedGuides && localizedGuides !== guides) {
    nodesById[DEMO_GUIDES_NODE_ID] = localizedGuides;
    changed = true;
  }
  const samples = nodesById[DEMO_SAMPLES_NODE_ID];
  const localizedSamples = samples && localizeDemoSamplesTitle(samples, locale);
  if (localizedSamples && localizedSamples !== samples) {
    nodesById[DEMO_SAMPLES_NODE_ID] = localizedSamples;
    changed = true;
  }
  const dive = nodesById[DEMO_DIVE_NODE_ID];
  const localized = dive && localizeDemoDiveTitle(dive, topics);
  if (localized && localized !== dive) {
    nodesById[DEMO_DIVE_NODE_ID] = localized;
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

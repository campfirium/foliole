import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { setExperimentalFeatureEnabled } from '../../../shared/platform/runtime/featurePreviewPreferences';

import { DEFAULT_WORKSPACE_RAIL_ITEMS } from './workspaceRailDefaults';
import {
  getWorkspaceRailSectionItems,
  loadWorkspaceRailItems,
  moveWorkspaceRailItem,
  saveWorkspaceRailItems
} from './workspaceRailSettings';

const ID = 'system.structure-view';
const topIds = () => getWorkspaceRailSectionItems(loadWorkspaceRailItems(), 'top').map((item) => item.id);

beforeEach(() => vi.stubGlobal('electronAPI', { invoke: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

it('joins a rearranged rail right below Feed, then stays where the user moves it', () => {
  setExperimentalFeatureEnabled('structureView', true);
  const previous = DEFAULT_WORKSPACE_RAIL_ITEMS.filter((item) => item.id !== ID);
  saveWorkspaceRailItems(moveWorkspaceRailItem(previous, 'system.feed', 'top', 0).filter((item) => item.id !== ID));

  expect(topIds().slice(0, 2)).toEqual(['system.feed', ID]);

  saveWorkspaceRailItems(moveWorkspaceRailItem(loadWorkspaceRailItems(), ID, 'top', 3));
  expect(topIds().indexOf(ID)).toBe(3);
});

it('appears in a released build only while the experimental feature is on', () => {
  vi.stubEnv('MODE', 'production');
  expect(topIds()).not.toContain(ID);

  setExperimentalFeatureEnabled('structureView', true);
  expect(topIds()[topIds().indexOf('system.feed') + 1]).toBe(ID);

  setExperimentalFeatureEnabled('structureView', false);
  expect(topIds()).not.toContain(ID);
});

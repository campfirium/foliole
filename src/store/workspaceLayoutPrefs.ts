import { APP_SETTINGS_STORAGE_KEYS } from '../shared/config/appSettings';
import {
  getWhitelistedLocalStorageItem,
  setWhitelistedLocalStorageItem
} from '../shared/platform/storage';

import { clampRightSidebarWidth } from './workspaceLayoutConstraints';

function readBooleanPreference(key: string, fallback: boolean) {
  const value = getWhitelistedLocalStorageItem(key);
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  return fallback;
}

function writeBooleanPreference(key: string, value: boolean) {
  setWhitelistedLocalStorageItem(key, value ? 'true' : 'false');
}

function readNumberPreference(key: string, fallback: number) {
  const value = getWhitelistedLocalStorageItem(key);
  if (value === null || value.trim() === '') {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function writeNumberPreference(key: string, value: number) {
  setWhitelistedLocalStorageItem(key, String(value));
}

export function loadListCollapsedPreference() {
  return readBooleanPreference(APP_SETTINGS_STORAGE_KEYS.listCollapsed, false);
}

export function saveListCollapsedPreference(value: boolean) {
  writeBooleanPreference(APP_SETTINGS_STORAGE_KEYS.listCollapsed, value);
}

export function loadRightSidebarCollapsedPreference() {
  return readBooleanPreference(APP_SETTINGS_STORAGE_KEYS.rightSidebarCollapsed, false);
}

export function saveRightSidebarCollapsedPreference(value: boolean) {
  writeBooleanPreference(APP_SETTINGS_STORAGE_KEYS.rightSidebarCollapsed, value);
}

export function loadWorkspaceLayoutPreferenceSnapshot(defaultLayoutState: {
  documentMaxWidth: number;
  isListCollapsed: boolean;
  isRightSidebarCollapsed: boolean;
  listWidth: number;
  rightSidebarWidth: number;
}) {
  return {
    documentMaxWidth: loadDocumentWidthPreference(defaultLayoutState.documentMaxWidth),
    isListCollapsed: loadListCollapsedPreference(),
    listWidth: loadListWidthPreference(defaultLayoutState.listWidth),
    isRightSidebarCollapsed: loadRightSidebarCollapsedPreference(),
    rightSidebarWidth: loadRightSidebarWidthPreference(defaultLayoutState.rightSidebarWidth)
  };
}

export function loadListWidthPreference(fallback: number) {
  return readNumberPreference(APP_SETTINGS_STORAGE_KEYS.listWidth, fallback);
}

export function saveListWidthPreference(value: number) {
  writeNumberPreference(APP_SETTINGS_STORAGE_KEYS.listWidth, value);
}

export function loadDualListWidthPreference(fallback: number) {
  return readNumberPreference(APP_SETTINGS_STORAGE_KEYS.dualListWidth, fallback);
}

export function saveDualListWidthPreference(value: number) {
  writeNumberPreference(APP_SETTINGS_STORAGE_KEYS.dualListWidth, value);
}

export type FeedRightPanelPreference = 'outline' | 'assistant';

/** Feed keeps its own column widths, collapse states and right sidebar panel, apart from the library's. */
export function loadFeedLayoutPreference(fallback: { listWidth: number; rightSidebarWidth: number }) {
  const panel = getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.feedRightPanel);
  return {
    listCollapsed: readBooleanPreference(APP_SETTINGS_STORAGE_KEYS.feedListCollapsed, false),
    listWidth: readNumberPreference(APP_SETTINGS_STORAGE_KEYS.feedListWidth, fallback.listWidth),
    rightPanel: (panel === 'assistant' ? 'assistant' : 'outline') as FeedRightPanelPreference,
    rightSidebarCollapsed: readBooleanPreference(APP_SETTINGS_STORAGE_KEYS.feedRightSidebarCollapsed, true),
    rightSidebarWidth: clampRightSidebarWidth(readNumberPreference(APP_SETTINGS_STORAGE_KEYS.feedRightSidebarWidth, fallback.rightSidebarWidth))
  };
}

export function saveFeedLayoutPreference(value: {
  listCollapsed: boolean;
  listWidth: number;
  rightPanel: FeedRightPanelPreference;
  rightSidebarCollapsed: boolean;
  rightSidebarWidth: number;
}) {
  writeBooleanPreference(APP_SETTINGS_STORAGE_KEYS.feedListCollapsed, value.listCollapsed);
  writeNumberPreference(APP_SETTINGS_STORAGE_KEYS.feedListWidth, value.listWidth);
  setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.feedRightPanel, value.rightPanel);
  writeBooleanPreference(APP_SETTINGS_STORAGE_KEYS.feedRightSidebarCollapsed, value.rightSidebarCollapsed);
  writeNumberPreference(APP_SETTINGS_STORAGE_KEYS.feedRightSidebarWidth, clampRightSidebarWidth(value.rightSidebarWidth));
}

export function loadFeedDualListWidthPreference(fallback: number) {
  return readNumberPreference(APP_SETTINGS_STORAGE_KEYS.feedDualListWidth, fallback);
}

export function saveFeedDualListWidthPreference(value: number) {
  writeNumberPreference(APP_SETTINGS_STORAGE_KEYS.feedDualListWidth, value);
}

export function loadVirtualSectionHeightPreference(fallback: number) {
  return readNumberPreference(APP_SETTINGS_STORAGE_KEYS.virtualSectionHeight, fallback);
}

export function saveVirtualSectionHeightPreference(value: number) {
  writeNumberPreference(APP_SETTINGS_STORAGE_KEYS.virtualSectionHeight, value);
}

export function loadExternalSectionHeightPreference(fallback: number) {
  return readNumberPreference(APP_SETTINGS_STORAGE_KEYS.externalSectionHeight, fallback);
}

export function saveExternalSectionHeightPreference(value: number) {
  writeNumberPreference(APP_SETTINGS_STORAGE_KEYS.externalSectionHeight, value);
}

export function loadDocumentWidthPreference(fallback: number) {
  return readNumberPreference(APP_SETTINGS_STORAGE_KEYS.documentWidth, fallback);
}

export function saveDocumentWidthPreference(value: number) {
  writeNumberPreference(APP_SETTINGS_STORAGE_KEYS.documentWidth, value);
}

export function loadRightSidebarWidthPreference(fallback: number) {
  return clampRightSidebarWidth(readNumberPreference(APP_SETTINGS_STORAGE_KEYS.rightSidebarWidth, fallback));
}

export function saveRightSidebarWidthPreference(value: number) {
  writeNumberPreference(APP_SETTINGS_STORAGE_KEYS.rightSidebarWidth, clampRightSidebarWidth(value));
}

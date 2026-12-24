import { useSyncExternalStore } from 'react';

import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../shared/platform/storage';

/** How every link panel looks: chosen in one, followed by all, and kept for the next. */
export interface LinkPanelViewSettings {
  /** Only the title bar, with everything else in its menu. */
  compact: boolean;
  pageZoom: number;
  textZoom: number;
}

export const LINK_PANEL_ZOOM = { max: 200, min: 50, step: 10 } as const;
const DEFAULT_VIEW: LinkPanelViewSettings = { compact: false, pageZoom: 100, textZoom: 100 };

let current: LinkPanelViewSettings | null = null;
const listeners = new Set<() => void>();

function readZoom(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(LINK_PANEL_ZOOM.max, Math.max(LINK_PANEL_ZOOM.min, Math.round(value)))
    : 100;
}

function load(): LinkPanelViewSettings {
  const raw = getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.linkPanelView);
  if (!raw) return DEFAULT_VIEW;
  try {
    const saved = JSON.parse(raw) as Partial<LinkPanelViewSettings> | null;
    return { compact: saved?.compact === true, pageZoom: readZoom(saved?.pageZoom), textZoom: readZoom(saved?.textZoom) };
  } catch {
    return DEFAULT_VIEW;
  }
}

function getLinkPanelView() {
  current ??= load();
  return current;
}

export function changeLinkPanelView(change: Partial<LinkPanelViewSettings>) {
  const next = { ...getLinkPanelView(), ...change };
  current = { compact: next.compact, pageZoom: readZoom(next.pageZoom), textZoom: readZoom(next.textZoom) };
  setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.linkPanelView, JSON.stringify(current));
  listeners.forEach((listener) => listener());
}

export function useLinkPanelView() {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getLinkPanelView);
}

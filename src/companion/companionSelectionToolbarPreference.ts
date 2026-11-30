import { Capacitor, registerPlugin } from '@capacitor/core';
import { useLayoutEffect, useSyncExternalStore } from 'react';

import {
  applySelectionToolbarOpacityPercent, getSelectionToolbarEnabled, getSelectionToolbarOpacityPercent,
  setSelectionToolbarEnabled, setSelectionToolbarOpacityPercent
} from '../features/editor/model/selectionToolbarSettings';
import { getImageFocusTransparencyPercent, setImageFocusTransparencyPercent } from '../features/settings/model/appearanceReadingModeSettings';
import { logRuntimeError } from '../shared/platform/runtimeLogging';

export interface CompanionToolbarAppearance {
  selectionToolbarEnabled: boolean;
  selectionToolbarOpacityPercent: number;
  imageFocusTransparencyPercent: number;
}

interface NativeSelectionMenuHost {
  setNativeSelectionMenu(options: { enabled: boolean }): Promise<void>;
}
const nativeSelectionMenu = registerPlugin<NativeSelectionMenuHost>('FolioleCompanionBootstrap');

function read(): CompanionToolbarAppearance {
  return {
    selectionToolbarEnabled: getSelectionToolbarEnabled(),
    selectionToolbarOpacityPercent: getSelectionToolbarOpacityPercent(),
    imageFocusTransparencyPercent: getImageFocusTransparencyPercent()
  };
}

let current = read();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function getSnapshot() {
  return current;
}

const TEXT_EDITOR_SELECTOR = 'input, textarea, [contenteditable="true"]';

/**
 * Native hosts clear the system selection menu while the app toolbar owns reading selections.
 * Android detects text editors itself; iPhone cannot, so focus is reported from here.
 */
function syncNativeSelectionMenu(toolbarEnabled: boolean) {
  if (!Capacitor.isNativePlatform()) return () => {};
  let sent: boolean | null = null;
  const send = (enabled: boolean) => {
    if (enabled === sent) return;
    sent = enabled;
    void nativeSelectionMenu.setNativeSelectionMenu({ enabled }).catch((error: unknown) => logRuntimeError(
      'Native selection menu update failed', { area: 'native', action: 'selection-menu-update', error }));
  };
  if (Capacitor.getPlatform() !== 'ios') {
    send(!toolbarEnabled);
    return () => {};
  }
  const sync = () => send(!toolbarEnabled || Boolean(document.activeElement?.closest(TEXT_EDITOR_SELECTOR)));
  // focusout fires before the next element takes focus, so read it a task later.
  const syncAfterBlur = () => { window.setTimeout(sync); };
  document.addEventListener('focusin', sync);
  document.addEventListener('focusout', syncAfterBlur);
  sync();
  return () => {
    document.removeEventListener('focusin', sync);
    document.removeEventListener('focusout', syncAfterBlur);
  };
}

function applyAppearance(value: CompanionToolbarAppearance) {
  applySelectionToolbarOpacityPercent(value.selectionToolbarOpacityPercent);
  document.documentElement.style.setProperty('--app-image-focus-opacity', String((100 - value.imageFocusTransparencyPercent) / 100));
}

/** Returns false when local storage rejected the write. */
export function updateCompanionToolbarAppearance(patch: Partial<CompanionToolbarAppearance>) {
  try {
    if (patch.selectionToolbarEnabled !== undefined) setSelectionToolbarEnabled(patch.selectionToolbarEnabled);
    if (patch.selectionToolbarOpacityPercent !== undefined) setSelectionToolbarOpacityPercent(patch.selectionToolbarOpacityPercent);
    if (patch.imageFocusTransparencyPercent !== undefined) setImageFocusTransparencyPercent(patch.imageFocusTransparencyPercent);
  } catch {
    return false;
  }
  current = read();
  for (const listener of listeners) listener();
  return true;
}

export function useCompanionToolbarAppearance() {
  return useSyncExternalStore(subscribe, getSnapshot);
}

/** Mounted once at the companion root so reading surfaces and native selection start from the saved values. */
export function useApplyCompanionToolbarAppearance() {
  const value = useCompanionToolbarAppearance();
  useLayoutEffect(() => { applyAppearance(value); }, [value]);
  useLayoutEffect(() => syncNativeSelectionMenu(value.selectionToolbarEnabled), [value.selectionToolbarEnabled]);
}

import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { getDimImagesInDarkMode, setDimImagesInDarkMode } from '../features/settings/model/appearanceReadingModeSettings';
import { resolveBaseColorMode, type BaseColorMode } from '../features/settings/model/baseColorMode';
import { applyCompanionHostAppearance } from '../shared/platform/companion/runtime/companionAppearance';

import { readCompanionColorMode, saveCompanionColorMode } from './companionReadingColorMode';
import { useCompanionReadingScope } from './companionReadingScope';
import { useCompanionPdfReadingMode } from './useCompanionPdfReadingMode';
import { useCompanionReadingColors } from './useCompanionReadingColors';

function useResolvedColorMode(mode: BaseColorMode) {
  const [resolved, setResolved] = useState(() => resolveBaseColorMode(mode));
  useLayoutEffect(() => {
    const refresh = () => setResolved(resolveBaseColorMode(mode));
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    refresh();
    if (media?.addEventListener) media.addEventListener('change', refresh);
    else media?.addListener(refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      if (media?.removeEventListener) media.removeEventListener('change', refresh);
      else media?.removeListener(refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [mode]);
  return mode === 'system' ? resolved : mode;
}

function useApplyColorMode(mode: ReturnType<typeof useResolvedColorMode>) {
  const [hostError, setHostError] = useState(false);
  const pending = useRef(Promise.resolve());
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.resolvedBaseColor = mode;
    root.style.colorScheme = mode;
    const channels = getComputedStyle(root).getPropertyValue('--color-canvas').trim();
    const background = channels ? `#${channels.split(/\s+/).map((value) => Number(value).toString(16).padStart(2, '0')).join('')}` : '';
    if (background) {
      for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.setAttribute('content', background);
    }
    let active = true;
    pending.current = pending.current.then(() => applyCompanionHostAppearance(mode, background)).then(() => {
      if (active) setHostError(false);
    }).catch(() => { if (active) setHostError(true); });
    return () => { active = false; };
  }, [mode]);
  return hostError;
}

interface CompanionColorModeValue extends ReturnType<typeof useCompanionPdfReadingMode>, ReturnType<typeof useCompanionReadingColors> {
  mode: BaseColorMode;
  dimImages: boolean;
  dimImagesSaveError: boolean;
  updateDimImages(value: boolean): void;
  saveError: boolean;
  hostError: boolean;
  updateMode(mode: BaseColorMode): void;
}

const CompanionColorModeContext = createContext<CompanionColorModeValue | null>(null);

export function CompanionColorModeProvider({ children }: { children: ReactNode }) {
  // Read on every render: the library and the Feed reader each have their own choice.
  useCompanionReadingScope();
  const [, setModeRevision] = useState(0);
  const mode = readCompanionColorMode();
  const [dimImages, setDimImages] = useState(getDimImagesInDarkMode);
  const [dimImagesSaveError, setDimImagesSaveError] = useState(false);
  useLayoutEffect(() => {
    document.documentElement.dataset.dimImagesInDarkMode = String(dimImages);
  }, [dimImages]);
  const updateDimImages = (next: boolean) => {
    try {
      setDimImagesInDarkMode(next);
      setDimImages(next);
      setDimImagesSaveError(false);
    } catch { setDimImagesSaveError(true); }
  };
  const [saveError, setSaveError] = useState(false);
  const resolved = useResolvedColorMode(mode);
  const hostError = useApplyColorMode(resolved);
  const pdf = useCompanionPdfReadingMode(resolved);
  const colors = useCompanionReadingColors(resolved);
  const updateMode = (next: BaseColorMode) => {
    try {
      saveCompanionColorMode(next);
      setModeRevision(value => value + 1);
      setSaveError(false);
    } catch { setSaveError(true); }
  };
  return <CompanionColorModeContext.Provider value={{ ...pdf, ...colors, mode, saveError, hostError, updateMode, dimImages, dimImagesSaveError, updateDimImages }}>
    {children}
  </CompanionColorModeContext.Provider>;
}

export function useCompanionColorMode() {
  return useContext(CompanionColorModeContext);
}

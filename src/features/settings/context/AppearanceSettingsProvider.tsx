import { useState, type ReactNode } from 'react';

import { getImageFocusTransparencyPercent } from '../model/appearanceReadingModeSettings';
import {
  getAccentColorPreset,
  getClozeColorPreset,
  getCustomInterfaceFont,
  getCustomMonospaceFont,
  getDimImagesInDarkMode,
  getFontColorPreset,
  getHighlightColorPreset,
  getInterfaceFontPreset,
  getInterfaceFontSize,
  getMonospaceFontPreset,
  getPdfReadingMode,
  getSelectionColorPreset,
  getWorkspaceDividerOpacityPercent,
  getWorkspaceSurfaceAssignments,
  getWorkspaceSurfacePalette,
  getWorkspaceSurfaceToneShift
} from '../model/appearanceSettings';
import { useActiveWorkspaceSurfaceTarget } from '../model/workspaceSurfaceScope';

import { useEditorSettingsStateValues } from './appearanceEditorState';
import { getInitialAppearanceModeState } from './appearanceModeState';
import { useReadingAppearanceState } from './appearanceReadingState';
import { AppearanceSettingsContext, useAppearanceSettings, useOptionalAppearanceSettings } from './appearanceSettingsContext';
import { useAppearanceSettingsValue } from './appearanceSettingsValue';
import { useAppearanceSideEffects } from './appearanceSideEffects';
import { useBaseColorModeCycle } from './baseColorModeCycle';
import { useNavigationTypographyState } from './navigationTypographyState';
import { useFeedWorkspaceSurfaceState } from './useFeedWorkspaceSurfaceState';

function useModeScopedAppearanceState(resolvedBaseColorMode: 'dark' | 'light') {
  const [accentColorPresetState, setAccentColorPresetState] = useState(() => getAccentColorPreset(resolvedBaseColorMode));
  const [fontColorPresetState, setFontColorPresetState] = useState(() => getFontColorPreset(resolvedBaseColorMode));
  const [selectionColorPresetState, setSelectionColorPresetState] = useState(() => getSelectionColorPreset(resolvedBaseColorMode));
  const [highlightColorPresetState, setHighlightColorPresetState] = useState(() => getHighlightColorPreset(resolvedBaseColorMode));
  const [clozeColorPresetState, setClozeColorPresetState] = useState(() => getClozeColorPreset(resolvedBaseColorMode));
  const [workspaceSurfacePaletteState, setWorkspaceSurfacePaletteState] = useState(() => getWorkspaceSurfacePalette(resolvedBaseColorMode));
  const [workspaceSurfaceAssignmentsState, setWorkspaceSurfaceAssignmentsState] = useState(() => getWorkspaceSurfaceAssignments(resolvedBaseColorMode));
  const [workspaceSurfaceToneShiftState, setWorkspaceSurfaceToneShiftState] = useState(() => getWorkspaceSurfaceToneShift(resolvedBaseColorMode));
  return {
    accentColorPresetState,
    clozeColorPresetState,
    fontColorPresetState,
    highlightColorPresetState,
    selectionColorPresetState,
    setAccentColorPresetState,
    setClozeColorPresetState,
    setFontColorPresetState,
    setHighlightColorPresetState,
    setSelectionColorPresetState,
    setWorkspaceSurfaceAssignmentsState,
    setWorkspaceSurfacePaletteState,
    setWorkspaceSurfaceToneShiftState,
    workspaceSurfaceAssignmentsState,
    workspaceSurfacePaletteState,
    workspaceSurfaceToneShiftState
  };
}

export function useAppearanceStateValues() {
  const initialModeState = getInitialAppearanceModeState();
  const editorSettings = useEditorSettingsStateValues();
  const readingSettings = useReadingAppearanceState();
  const navigationTypography = useNavigationTypographyState();
  const modeScoped = useModeScopedAppearanceState(initialModeState.resolvedBaseColorMode);
  const baseColorModeCycle = useBaseColorModeCycle();
  const [baseColorModeState, setBaseColorModeState] = useState(() => initialModeState.baseColorMode);
  const [imageFocusTransparencyPercentState, setImageFocusTransparencyPercentState] = useState(getImageFocusTransparencyPercent);
  const [dimImagesInDarkModeState, setDimImagesInDarkModeState] = useState(() => getDimImagesInDarkMode());
  const [resolvedBaseColorModeState, setResolvedBaseColorModeState] = useState(() => initialModeState.resolvedBaseColorMode);
  const [pdfReadingModeState, setPdfReadingModeState] = useState(() => getPdfReadingMode());
  const [interfaceFontPresetState, setInterfaceFontPresetState] = useState(() => getInterfaceFontPreset());
  const [customInterfaceFontState, setCustomInterfaceFontState] = useState(() => getCustomInterfaceFont());
  const [monospaceFontPresetState, setMonospaceFontPresetState] = useState(() => getMonospaceFontPreset());
  const [customMonospaceFontState, setCustomMonospaceFontState] = useState(() => getCustomMonospaceFont());
  const [interfaceFontSizeState, setInterfaceFontSizeState] = useState(() => getInterfaceFontSize());
  const [workspaceDividerOpacityPercentState, setWorkspaceDividerOpacityPercentState] =
    useState(() => getWorkspaceDividerOpacityPercent());
  const activeWorkspaceSurfaceTarget = useActiveWorkspaceSurfaceTarget();
  const feedWorkspaceSurface = useFeedWorkspaceSurfaceState({
    mainAssignments: modeScoped.workspaceSurfaceAssignmentsState,
    mainBasePalette: modeScoped.workspaceSurfacePaletteState,
    mainToneShift: modeScoped.workspaceSurfaceToneShiftState,
    mode: resolvedBaseColorModeState
  });

  return {
    ...modeScoped,
    ...editorSettings,
    ...readingSettings,
    ...navigationTypography,
    ...baseColorModeCycle,
    activeWorkspaceSurfaceTarget,
    baseColorModeState,
    dimImagesInDarkModeState,
    feedWorkspaceSurface,
    imageFocusTransparencyPercentState,
    customInterfaceFontState,
    customMonospaceFontState,
    interfaceFontPresetState,
    interfaceFontSizeState,
    monospaceFontPresetState,
    pdfReadingModeState,
    resolvedBaseColorModeState,
    setBaseColorModeState,
    setDimImagesInDarkModeState,
    setImageFocusTransparencyPercentState,
    setCustomInterfaceFontState,
    setCustomMonospaceFontState,
    setInterfaceFontPresetState,
    setInterfaceFontSizeState,
    setMonospaceFontPresetState,
    setPdfReadingModeState,
    setResolvedBaseColorModeState,
    setWorkspaceDividerOpacityPercentState,
    workspaceDividerOpacityPercentState
  };
}

function useAppearanceSettingsState() {
  const state = useAppearanceStateValues();
  useAppearanceSideEffects(state);
  return useAppearanceSettingsValue(state);
}

export function AppearanceSettingsProvider({ children }: { children: ReactNode }) {
  const value = useAppearanceSettingsState();
  return <AppearanceSettingsContext.Provider value={value}>{children}</AppearanceSettingsContext.Provider>;
}

export { useAppearanceSettings, useOptionalAppearanceSettings };

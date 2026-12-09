import { useEffect, useLayoutEffect } from 'react';

import { loadRuntimeSystemColorMode, subscribeRuntimeSystemColorMode } from '../../../shared/platform/runtime/systemColorMode';
import { applySelectionToolbarOpacityPercent } from '../../editor/model/selectionToolbarSettings';
import {
  applyAppearanceSettings,
  getAccentColorPreset,
  getClozeColorPreset,
  getFontColorPreset,
  getHighlightColorPreset,
  getSelectionColorPreset,
  getWorkspaceSurfaceAssignments,
  getWorkspaceSurfacePalette,
  getWorkspaceSurfaceToneShift
} from '../model/appearanceSettings';
import { resolveBaseColorMode } from '../model/baseColorMode';
import { resolveActiveWorkspaceSurface } from '../model/feedWorkspaceSurfaceSettings';

import type { useAppearanceStateValues } from './AppearanceSettingsProvider';

const usePrePaintEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

type AppearanceStateValues = ReturnType<typeof useAppearanceStateValues>;

function readModeScopedAppearanceState(resolvedBaseColorMode: 'dark' | 'light') {
  return {
    accentColorPreset: getAccentColorPreset(resolvedBaseColorMode),
    clozeColorPreset: getClozeColorPreset(resolvedBaseColorMode),
    fontColorPreset: getFontColorPreset(resolvedBaseColorMode),
    highlightColorPreset: getHighlightColorPreset(resolvedBaseColorMode),
    selectionColorPreset: getSelectionColorPreset(resolvedBaseColorMode),
    workspaceSurfaceAssignments: getWorkspaceSurfaceAssignments(resolvedBaseColorMode),
    workspaceSurfacePalette: getWorkspaceSurfacePalette(resolvedBaseColorMode),
    workspaceSurfaceToneShift: getWorkspaceSurfaceToneShift(resolvedBaseColorMode)
  };
}

function applyModeScopedAppearanceState(
  state: AppearanceStateValues,
  nextState: ReturnType<typeof readModeScopedAppearanceState>
) {
  state.setAccentColorPresetState(nextState.accentColorPreset);
  state.setSelectionColorPresetState(nextState.selectionColorPreset);
  state.setFontColorPresetState(nextState.fontColorPreset);
  state.setHighlightColorPresetState(nextState.highlightColorPreset);
  state.setClozeColorPresetState(nextState.clozeColorPreset);
  state.setWorkspaceSurfacePaletteState(nextState.workspaceSurfacePalette);
  state.setWorkspaceSurfaceAssignmentsState(nextState.workspaceSurfaceAssignments);
  state.setWorkspaceSurfaceToneShiftState(nextState.workspaceSurfaceToneShift);
}

function useResolvedBaseColorEffect(state: AppearanceStateValues) {
  useEffect(() => {
    const updateResolvedMode = () => {
      state.setResolvedBaseColorModeState(resolveBaseColorMode(state.baseColorModeState));
    };
    updateResolvedMode();
    if (state.baseColorModeState !== 'system') {
      return undefined;
    }
    const unsubscribe = subscribeRuntimeSystemColorMode(updateResolvedMode);
    if (unsubscribe) {
      let active = true;
      // The cached system mode goes stale while an explicit mode leaves it unsubscribed.
      void loadRuntimeSystemColorMode().then(() => {
        if (active) updateResolvedMode();
      });
      return () => {
        active = false;
        unsubscribe();
      };
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    mediaQuery.addEventListener('change', updateResolvedMode);
    return () => mediaQuery.removeEventListener('change', updateResolvedMode);
  }, [state.baseColorModeState, state.setResolvedBaseColorModeState]);
}

function useModeScopedAppearanceEffect(state: AppearanceStateValues) {
  usePrePaintEffect(() => {
    const nextState = readModeScopedAppearanceState(state.resolvedBaseColorModeState);
    applyModeScopedAppearanceState(state, nextState);
  }, [state.resolvedBaseColorModeState]);
}

function applyResolvedAppearanceFromState(state: AppearanceStateValues) {
  const modeScopedState = readModeScopedAppearanceState(state.resolvedBaseColorModeState);
  const activeSurface = resolveActiveWorkspaceSurface({
    activeTarget: state.activeWorkspaceSurfaceTarget,
    feedAssignments: state.feedWorkspaceSurface.value.assignments,
    feedCustomEnabled: state.feedWorkspaceSurface.value.customEnabled,
    feedPalette: state.feedWorkspaceSurface.basePalette,
    feedToneShift: state.feedWorkspaceSurface.value.toneShift,
    mainAssignments: modeScopedState.workspaceSurfaceAssignments,
    mainPalette: modeScopedState.workspaceSurfacePalette,
    mainToneShift: modeScopedState.workspaceSurfaceToneShift,
    mode: state.resolvedBaseColorModeState
  });
  applyAppearanceSettings({
    accentColor: modeScopedState.accentColorPreset,
    baseColor: state.baseColorModeState,
    resolvedBaseColor: state.resolvedBaseColorModeState,
    dimImagesInDarkMode: state.dimImagesInDarkModeState,
    pdfReadingMode: state.pdfReadingModeState,
    readingContentWidth: state.readingContentWidthState,
    readingFontWeight: state.readingFontWeightSettings.value,
    readingLineHeight: state.readingLineHeightState,
    readingParagraphSpacing: state.readingParagraphSpacingState,
    clozeColor: modeScopedState.clozeColorPreset,
    customInterfaceFont: state.customInterfaceFontState,
    customMonospaceFont: state.customMonospaceFontState,
    fontColor: modeScopedState.fontColorPreset,
    highlightColor: modeScopedState.highlightColorPreset,
    selectionColor: modeScopedState.selectionColorPreset,
    interfaceFont: state.interfaceFontPresetState,
    interfaceFontSize: state.interfaceFontSizeState,
    monospaceFont: state.monospaceFontPresetState,
    workspaceDividerOpacityPercent: state.workspaceDividerOpacityPercentState,
    workspaceSurfaceAssignments: activeSurface.assignments,
    workspaceSurfacePalette: activeSurface.palette
  });
  applySelectionToolbarOpacityPercent(state.selectionToolbarOpacityPercentState);
}

function useApplyAppearanceEffect(state: AppearanceStateValues) {
  usePrePaintEffect(() => {
    applyResolvedAppearanceFromState(state);
  }, [
    state.accentColorPresetState,
    state.activeWorkspaceSurfaceTarget,
    state.baseColorModeState,
    state.clozeColorPresetState,
    state.customInterfaceFontState,
    state.customMonospaceFontState,
    state.dimImagesInDarkModeState,
    state.feedWorkspaceSurface.basePalette,
    state.feedWorkspaceSurface.value,
    state.fontColorPresetState,
    state.highlightColorPresetState,
    state.interfaceFontPresetState,
    state.interfaceFontSizeState,
    state.monospaceFontPresetState,
    state.pdfReadingModeState,
    state.readingContentWidthState,
    state.readingFontWeightSettings.value,
    state.readingLineHeightState,
    state.readingParagraphSpacingState,
    state.selectionColorPresetState,
    state.selectionToolbarOpacityPercentState,
    state.resolvedBaseColorModeState,
    state.workspaceDividerOpacityPercentState,
    state.workspaceSurfaceAssignmentsState,
    state.workspaceSurfacePaletteState,
    state.workspaceSurfaceToneShiftState
  ]);
}

export function useAppearanceSideEffects(state: AppearanceStateValues) {
  useResolvedBaseColorEffect(state);
  useModeScopedAppearanceEffect(state);
  useApplyAppearanceEffect(state);
  usePrePaintEffect(() => {
    document.documentElement.style.setProperty('--app-image-focus-opacity', String((100 - state.imageFocusTransparencyPercentState) / 100));
  }, [state.imageFocusTransparencyPercentState]);
}

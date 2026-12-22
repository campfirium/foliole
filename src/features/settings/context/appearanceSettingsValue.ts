import { useMemo } from 'react';

import { applyWorkspaceSurfaceToneShift } from '../model/appearanceSettings';
import { resolveActiveWorkspaceSurface } from '../model/feedWorkspaceSurfaceSettings';

import { createAppearanceActions } from './appearanceSettingsActions';
import type { AppearanceSettingsContextValue } from './appearanceSettingsContext';
import type { useAppearanceStateValues } from './AppearanceSettingsProvider';

type AppearanceStateValues = ReturnType<typeof useAppearanceStateValues>;

function createSelectionToolbarSettingsValue(state: AppearanceStateValues) {
  return {
    selectionToolbarEnabled: state.selectionToolbarEnabledState,
    selectionToolbarOpacityPercent: state.selectionToolbarOpacityPercentState
  };
}

function createReadingSettingsValue(state: AppearanceStateValues) {
  return {
    immersiveDoubleClickEditEnabled: state.immersiveDoubleClickEditEnabledState,
    readingContentWidth: state.readingContentWidthState,
    readingFontWeightSettings: state.readingFontWeightSettings,
    readingLineHeight: state.readingLineHeightState,
    readingParagraphSpacing: state.readingParagraphSpacingState
  };
}

function createWorkspaceSettingsValue(state: AppearanceStateValues) {
  const mainEffectivePalette = applyWorkspaceSurfaceToneShift(
    state.workspaceSurfacePaletteState,
    state.workspaceSurfaceToneShiftState,
    state.resolvedBaseColorModeState
  );
  const active = resolveActiveWorkspaceSurface({
    activeTarget: state.activeWorkspaceSurfaceTarget,
    feedAssignments: state.feedWorkspaceSurface.value.assignments,
    feedCustomEnabled: state.feedWorkspaceSurface.value.customEnabled,
    feedPalette: state.feedWorkspaceSurface.basePalette,
    feedToneShift: state.feedWorkspaceSurface.value.toneShift,
    mainAssignments: state.workspaceSurfaceAssignmentsState,
    mainPalette: state.workspaceSurfacePaletteState,
    mainToneShift: state.workspaceSurfaceToneShiftState,
    mode: state.resolvedBaseColorModeState
  });
  return {
    activeWorkspaceSurfaceAssignments: active.assignments,
    activeWorkspaceSurfacePalette: active.palette,
    activeWorkspaceSurfaceTarget: state.activeWorkspaceSurfaceTarget,
    feedWorkspaceSurface: state.feedWorkspaceSurface.value,
    workspaceDividerOpacityPercent: state.workspaceDividerOpacityPercentState,
    workspaceSurfaceAssignments: state.workspaceSurfaceAssignmentsState,
    workspaceSurfacePalette: mainEffectivePalette,
    workspaceSurfaceToneShift: state.workspaceSurfaceToneShiftState
  };
}

function createNavigationTypographyValue(state: AppearanceStateValues) {
  return {
    nodeListRowSpacing: state.nodeListRowSpacingState,
    resetNodeListRowSpacing: state.resetNodeListRowSpacing,
    setNodeListRowSpacing: state.setNodeListRowSpacing,
    topicListFontSize: state.topicListFontSizeState,
    resetTopicListFontSize: state.resetTopicListFontSize,
    setTopicListFontSize: state.setTopicListFontSize,
    topicListTitleLines: state.topicListTitleLinesState,
    setTopicListTitleLines: state.setTopicListTitleLines
  };
}

function createAppearanceSettingsContextValue(state: AppearanceStateValues): AppearanceSettingsContextValue {
  return {
      accentColorPreset: state.accentColorPresetState,
      autoLocalizeRemoteImages: state.autoLocalizeRemoteImagesState,
      baseColorMode: state.baseColorModeState,
      dimImagesInDarkMode: state.dimImagesInDarkModeState,
      imageFocusTransparencyPercent: state.imageFocusTransparencyPercentState,
      resolvedBaseColorMode: state.resolvedBaseColorModeState,
      clozeColorPreset: state.clozeColorPresetState,
      customInterfaceFont: state.customInterfaceFontState,
      customMonospaceFont: state.customMonospaceFontState,
      editorAppearanceKey: `${state.markdownSyntaxVisibilityState}-${state.frontmatterMetaFieldsState}-${state.editorDisplayModeState}`,
      editorDisplayMode: state.editorDisplayModeState,
      fontColorPreset: state.fontColorPresetState,
      frontmatterDisplayMode: state.frontmatterDisplayModeState,
      frontmatterMetaFields: state.frontmatterMetaFieldsState,
      feedFrontmatterMetaFields: state.feedFrontmatterMetaFieldsState,
      highlightColorPreset: state.highlightColorPresetState,
      selectionColorPreset: state.selectionColorPresetState,
      ...createSelectionToolbarSettingsValue(state),
      interfaceFontPreset: state.interfaceFontPresetState,
      interfaceFontSize: state.interfaceFontSizeState,
      isBaseColorModeSelectionActive: state.isBaseColorModeSelectionActiveState,
      markdownSyntaxVisibility: state.markdownSyntaxVisibilityState,
      monospaceFontPreset: state.monospaceFontPresetState,
      ...createNavigationTypographyValue(state),
      pdfReadingMode: state.pdfReadingModeState,
      ...createReadingSettingsValue(state),
      ...createWorkspaceSettingsValue(state),
      ...createAppearanceActions(state)
    };
}

export function useAppearanceSettingsValue(state: AppearanceStateValues): AppearanceSettingsContextValue {
  return useMemo(
    () => createAppearanceSettingsContextValue(state),
    [
      state.accentColorPresetState,
      state.autoLocalizeRemoteImagesState,
      state.baseColorModeState,
      state.dimImagesInDarkModeState,
      state.imageFocusTransparencyPercentState,
      state.clozeColorPresetState,
      state.customInterfaceFontState,
      state.customMonospaceFontState,
      state.editorDisplayModeState,
      state.fontColorPresetState,
      state.frontmatterDisplayModeState,
      state.frontmatterMetaFieldsState,
      state.feedFrontmatterMetaFieldsState,
      state.highlightColorPresetState,
      state.selectionColorPresetState, state.selectionToolbarEnabledState,
      state.selectionToolbarOpacityPercentState, state.resolvedBaseColorModeState,
      state.interfaceFontPresetState,
      state.interfaceFontSizeState,
      state.immersiveDoubleClickEditEnabledState,
      state.isBaseColorModeSelectionActiveState,
      state.markdownSyntaxVisibilityState,
      state.monospaceFontPresetState,
      state.nodeListRowSpacingState,
      state.topicListFontSizeState,
      state.topicListTitleLinesState,
      state.pdfReadingModeState,
      state.readingContentWidthState,
      state.readingFontWeightSettings,
      state.readingLineHeightState,
      state.readingParagraphSpacingState,
      state.activeWorkspaceSurfaceTarget,
      state.feedWorkspaceSurface.basePalette,
      state.feedWorkspaceSurface.value,
      state.workspaceDividerOpacityPercentState,
      state.workspaceSurfaceAssignmentsState,
      state.workspaceSurfacePaletteState,
      state.workspaceSurfaceToneShiftState
    ]);
}

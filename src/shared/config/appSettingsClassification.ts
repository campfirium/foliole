import { APP_SETTINGS_STORAGE_KEYS } from './appSettings.js';

export const APP_SETTINGS_PERSISTENCE_KINDS = {
  rendererPreference: 'renderer-preference',
  runtimeMirroredRendererSnapshot: 'runtime-mirrored-renderer-snapshot',
  desktopRuntimeState: 'desktop-runtime-state',
  crossHostSyncState: 'cross-host-sync-state',
  uiSessionOnly: 'ui-session-only'
} as const;

type AppSettingsPersistenceKind =
  (typeof APP_SETTINGS_PERSISTENCE_KINDS)[keyof typeof APP_SETTINGS_PERSISTENCE_KINDS];
export type AppSettingsStorageName = keyof typeof APP_SETTINGS_STORAGE_KEYS;

export interface AppSettingsClassification {
  kind: AppSettingsPersistenceKind;
  allowLocalStorage: boolean;
  allowRuntimeAppSettings: boolean;
}

const RUNTIME_MIRRORED_APP_SETTING_NAMES = [
  'markdownSyntaxVisibility',
  'frontmatterDisplayMode',
  'frontmatterMetaFields',
  'highlightAnnotationPrefix',
  'annotationPanelPlacement',
  'longClozeFrontGuardMode',
  'longClozeFrontGuardSelectionMin',
  'longClozeFrontGuardFrontMax',
  'autoLocalizeRemoteImages',
  'remoteImageFailureHintDismissed',
  'readwiseOriginalFileTipDismissed',
  'searchEnhancementPromptDismissed',
  'selectionToolbarEnabled',
  'selectionToolbarOpacityPercent',
  'editorDisplayMode',
  'settingsActiveCategory',
  'publishingExpandedSections',
  'workspaceRailItems',
  'documentHeaderMenuItems',
  'editorContextMenuItems',
  'editorContextMenuOrder',
  'appLanguage',
  'customCopyOverrides',
  'formatCleanup',
  'appDisplayScalePercent',
  'macOsFontSmoothing',
  'contentRegionScales',
  'interfaceFont',
  'monospaceFont',
  'baseColor',
  'pdfReadingMode',
  'immersiveDoubleClickEditEnabled',
  'readingLineHeight',
  'readingFontWeight',
  'readingParagraphSpacing',
  'readingContentWidth',
  'dimImagesInDarkMode',
  'imageFocusTransparencyPercent',
  'fontColor',
  'accentColor',
  'selectionColor',
  'highlightColor',
  'clozeColor',
  'fontColorDark',
  'accentColorDark',
  'selectionColorDark',
  'highlightColorDark',
  'clozeColorDark',
  'workspaceSurfacePalette',
  'workspaceSurfaceAssignments',
  'workspaceSurfaceToneShift',
  'workspaceSurfacePaletteDark',
  'workspaceSurfaceAssignmentsDark',
  'workspaceSurfaceToneShiftDark',
  'feedWorkspaceSurfaceCustomEnabled',
  'feedWorkspaceSurfacePalette',
  'feedWorkspaceSurfaceAssignments',
  'feedWorkspaceSurfaceToneShift',
  'feedWorkspaceSurfacePaletteDark',
  'feedWorkspaceSurfaceAssignmentsDark',
  'feedWorkspaceSurfaceToneShiftDark',
  'workspaceSurfaceGeneratorMode',
  'workspaceSurfaceRecommendationId',
  'workspaceSurfaceAutoSeed',
  'workspaceSurfaceAutoOptions',
  'workspaceSurfaceRandomHistory',
  'workspaceSurfaceFavorites',
  'workspaceSurfaceGeneratorModeDark',
  'workspaceSurfaceRecommendationIdDark',
  'workspaceSurfaceAutoSeedDark',
  'workspaceSurfaceAutoOptionsDark',
  'workspaceSurfaceRandomHistoryDark',
  'workspaceSurfaceFavoritesDark',
  'workspaceDividerOpacityPercent',
  'interfaceFontSize',
  'customInterfaceFont',
  'customMonospaceFont',
  'mouseGestureLeftAction',
  'mouseGestureRightAction',
  'mouseGestureLeftUpAction',
  'mouseGestureLeftDownAction',
  'mouseGesturesEnabled',
  'mouseGestureBindings',
  'mouseGestureTrailVisible',
  'mouseGestureHintVisible',
  'mouseGestureTrailColor',
  'mouseGestureTrailLineWidth',
  'mouseGestureTrailOpacity',
  'mouseGestureSegmentThreshold',
  'mouseGestureTrailPointThreshold',
  'nodeIconPrimarySvg',
  'nodeIconSecondarySvg',
  'nodeIconPrimaryLucideIcon',
  'nodeIconSecondaryLucideIcon',
  'nodeIconPrimaryAppearance',
  'nodeIconSecondaryAppearance',
  'nodeIconReviewVariantMode',
  'nodeIconPendingStrokeStyle',
  'nodeIconScheduledStrokeStyle',
  'nodeIconDismissedStrokeStyle',
  'nodeIconPendingDashLength',
  'nodeIconScheduledDashLength',
  'nodeIconDismissedDashLength',
  'nodeIconPendingGapLength',
  'nodeIconScheduledGapLength',
  'nodeIconDismissedGapLength',
  'nodeIconPendingLineWidth',
  'nodeIconScheduledLineWidth',
  'nodeIconDismissedLineWidth',
  'nodeIconPendingColor',
  'nodeIconScheduledColor',
  'nodeIconDismissedColor',
  'nodeIconDismissedFadeEnabled',
  'nodeIconDismissedFadeOpacity',
  'nodeIconDismissedFadeWholeRow',
  'nodeIconPendingTopicAppearance',
  'nodeIconPendingItemAppearance',
  'nodeIconScheduledTopicAppearance',
  'nodeIconScheduledItemAppearance',
  'nodeIconDismissedTopicAppearance',
  'nodeIconDismissedItemAppearance',
  'nodeListRowSpacing',
  'folderSectionRetainedRows',
  'folderSectionGap',
  'nodeListManualCollapsed',
  'nodeListManualExpanded',
  'nodeTrashManualCollapsed',
  'viewHideDismissedTopics',
  'externalFoldersEnabled',
  'externalLibraryCollapsed',
  'externalLibraryFolderOrder',
  'externalDocumentLastOpenedAt',
  'listCollapsed',
  'listWidth',
  'sidebarLayoutTiers',
  'feedSidebarLayoutTiers',
  'dualListWidth',
  'feedListWidth',
  'feedDualListWidth',
  'feedRightSidebarCollapsed',
  'feedListCollapsed',
  'feedRightSidebarWidth',
  'feedRightPanel',
  'feedViewState',
  'workspaceDiveSectionTitle',
  'virtualSectionHeight',
  'externalSectionHeight',
  'documentWidth',
  'linkPanelSize',
  'externalDocumentPreviewPanelSize',
  'rightSidebarCollapsed',
  'rightSidebarWidth',
  'rightSidebarActivePanel',
  'rightSidebarPanelOrder',
  'materialHistoryShortcutsCollapsed',
  'materialHistoryView',
  'searchPaletteView',
  'folioleAideEnabled',
  'folioleAideFollowCurrentMaterial',
  'folioleAideModelSelection',
  'importManagementActivePage',
  'globalClipExistingClipboardFallbackEnabled',
  'quitOnWindowClose',
  'globalClipHintVisible',
  'globalClipToastPosition',
  'managedInboxPath',
  'commandRecents',
  'nodePaletteRecents',
  'moveFolderRecents',
  'searchPaletteShortcutsCollapsed',
  'actionHelpCardsEnabled',
  'fullTextSearchIndexStrategy',
  'commandShortcutOverrides',
  'webLookupEntries',
  'updateCheckState',
  'updateSyncWait',
  'devReviewStatusBarPersistenceEnabled',
  'devReviewStatusBarOpen'
] as const satisfies readonly AppSettingsStorageName[];

const RENDERER_PREFERENCE_APP_SETTING_NAMES = [
  'topicPostponeUnit',
  'experimentalFeatures',
  'feedbackRememberedContact',
  'feedRailUnreadDot',
  'feedListDensity',
  'feedReadingInlinePadding'
] as const satisfies readonly AppSettingsStorageName[];
const DESKTOP_RUNTIME_APP_SETTING_NAMES = [
  'manualComparisonDrafts',
  'pdfDocumentViews',
  'pdfAutoExpandWidth',
  'materialHistoryPins',
  'materialHistoryLastEdit',
  'superMemoGradeMap',
  'pdfTopBarsPreferences'
] as const satisfies readonly AppSettingsStorageName[];
const CROSS_HOST_SYNC_APP_SETTING_NAMES = [
  'desktopDeviceSyncEnabled',
  'desktopDeviceSyncPaused'
] as const satisfies readonly AppSettingsStorageName[];
const UI_SESSION_ONLY_APP_SETTING_NAMES = [] as const satisfies readonly AppSettingsStorageName[];

function createClassification(kind: AppSettingsPersistenceKind): AppSettingsClassification {
  return {
    kind,
    allowLocalStorage:
      kind === APP_SETTINGS_PERSISTENCE_KINDS.rendererPreference ||
      kind === APP_SETTINGS_PERSISTENCE_KINDS.runtimeMirroredRendererSnapshot,
    allowRuntimeAppSettings:
      kind === APP_SETTINGS_PERSISTENCE_KINDS.runtimeMirroredRendererSnapshot ||
      kind === APP_SETTINGS_PERSISTENCE_KINDS.desktopRuntimeState ||
      kind === APP_SETTINGS_PERSISTENCE_KINDS.crossHostSyncState
  };
}

function addClassifications(
  target: Partial<Record<AppSettingsStorageName, AppSettingsClassification>>,
  names: readonly AppSettingsStorageName[],
  kind: AppSettingsPersistenceKind
) {
  for (const name of names) {
    target[name] = createClassification(kind);
  }
}

const classifications: Partial<Record<AppSettingsStorageName, AppSettingsClassification>> = {};
addClassifications(
  classifications,
  RUNTIME_MIRRORED_APP_SETTING_NAMES,
  APP_SETTINGS_PERSISTENCE_KINDS.runtimeMirroredRendererSnapshot
);
addClassifications(classifications, RENDERER_PREFERENCE_APP_SETTING_NAMES, APP_SETTINGS_PERSISTENCE_KINDS.rendererPreference);
addClassifications(classifications, DESKTOP_RUNTIME_APP_SETTING_NAMES, APP_SETTINGS_PERSISTENCE_KINDS.desktopRuntimeState);
addClassifications(classifications, CROSS_HOST_SYNC_APP_SETTING_NAMES, APP_SETTINGS_PERSISTENCE_KINDS.crossHostSyncState);
addClassifications(classifications, UI_SESSION_ONLY_APP_SETTING_NAMES, APP_SETTINGS_PERSISTENCE_KINDS.uiSessionOnly);

export const APP_SETTINGS_CLASSIFICATIONS = classifications as Record<AppSettingsStorageName, AppSettingsClassification>;

function getClassifiedAppSettingsKeys(predicate: (classification: AppSettingsClassification) => boolean) {
  return Object.entries(APP_SETTINGS_CLASSIFICATIONS)
    .filter(([, classification]) => predicate(classification))
    .map(([name]) => APP_SETTINGS_STORAGE_KEYS[name as AppSettingsStorageName]);
}

export function getLocalStorageAppSettingsKeys() {
  return getClassifiedAppSettingsKeys((classification) => classification.allowLocalStorage);
}

export function getRuntimeAppSettingsKeys() {
  return getClassifiedAppSettingsKeys((classification) => classification.allowRuntimeAppSettings);
}

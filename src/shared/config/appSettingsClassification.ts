import { APP_SETTINGS_STORAGE_KEYS } from './appSettings.js';
import {
  APP_SETTINGS_PERSISTENCE_KINDS,
  createClassification,
  type AppSettingsClassification,
  type AppSettingsPersistenceKind
} from './appSettingsPersistenceKind.js';

export { APP_SETTINGS_PERSISTENCE_KINDS } from './appSettingsPersistenceKind.js';
export type { AppSettingsClassification } from './appSettingsPersistenceKind.js';

export type AppSettingsStorageName = keyof typeof APP_SETTINGS_STORAGE_KEYS;

const RUNTIME_MIRRORED_APP_SETTING_NAMES = [
  'markdownSyntaxVisibility',
  'frontmatterDisplayMode',
  'frontmatterMetaFields',
  'feedFrontmatterMetaFields',
  'highlightAnnotationPrefix',
  'annotationPanelPlacement',
  'longClozeFrontGuardMode',
  'longClozeFrontGuardSelectionMin',
  'longClozeFrontGuardFrontMax',
  'autoLocalizeRemoteImages',
  'remoteImageFailureHintDismissed',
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
  'topicListTitleLines',
  'folderSectionRetainedRows',
  'folderSectionGap',
  'folderSectionsOpen',
  'nodeListManualCollapsed',
  'nodeListManualExpanded',
  'nodeTrashManualCollapsed',
  'viewHideDismissedTopics',
  'externalFoldersEnabled',
  'externalLibraryCollapsed',
  'externalLibrarySetupOpened',
  'externalLibraryFolderOrder',
  'externalDocumentLastOpenedAt',
  'listCollapsed',
  'listWidth',
  'sidebarLayoutTiers',
  'feedSidebarLayoutTiers',
  'dualListWidth',
  'structureViewLayout',
  'structureViewCardWidth',
  'structureViewFontSize',
  'structureViewLines',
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
  'linkPanelView',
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
  'webLookupCopyPromptDismissed',
  'updateCheckState',
  'updateSyncWait',
  'whatsNewReviewedVersion',
  'devReviewStatusBarPersistenceEnabled',
  'devReviewStatusBarOpen'
] as const satisfies readonly AppSettingsStorageName[];

const RENDERER_PREFERENCE_APP_SETTING_NAMES = [
  'topicPostponeUnit',
  'experimentalFeatures',
  'feedbackRememberedContact',
  'feedRailUnreadDot',
  'feedReadingInlinePadding',
  'feedListTitleLines',
  'feedListSummaryLines',
  'feedListTitleFontSize',
  'feedListSummaryFontSize',
  'topicListFontSize'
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

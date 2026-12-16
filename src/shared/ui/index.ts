// Foundation controls: reusable across desktop workbench surfaces and companion shell.
export { AppBreadcrumb, type AppBreadcrumbItem } from './Breadcrumb';
export { AppButton } from './Button';
export { AppSwitch } from './AppSwitch';
export { AppDialog, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent, AppDialogDescription, AppDialogOverlay, AppDialogPortal, AppDialogTitle } from './Dialog';
export { AppIconButton } from './IconButton';
export { AppInput } from './Input';
export { AppTextarea } from './Textarea';
export { appFocusControlClassName, appFocusSilentClassName, appInputBorderFocusVisibleClassName, appInputFocusVisibleClassName } from './InputFocus';
export { LucideCatalogIcon, LUCIDE_ICON_OPTIONS } from './LucideIconCatalog';
export { AppPanel } from './Panel';
export { AppToolbar } from './Toolbar';
export { ToolbarActionGroup } from './ToolbarActionGroup';
export { AppTooltip, AppTooltipContent, AppTooltipTrigger } from './Tooltip';
export { AppTooltipContentLayout } from './TooltipContentLayout';
export { TruncatedTextTooltip } from './TruncatedTextTooltip';

// Feedback and status surfaces: empty, loading, error, badges, confirmation, and startup fallback.
export { AppConfirmationProvider } from './AppConfirmationProvider';
export { AppNoticeDialog } from './AppNoticeDialog';
export { requestAppConfirmation, requestAppTextInput, type AppConfirmationOptions, type AppTextInputOptions } from './appConfirmation';
export { AppEmptyState, AppErrorState, AppLoadingState, AppSpinner } from './EmptyState';
export { AppStatusBadge } from './StatusBadge';
export { AppStatistic } from './Statistic';

export { type StartupErrorActions, type StartupErrorViewModel, type StartupSurfaceAction, type StartupSurfaceModel } from './StartupSurface';

// Floating surfaces: dropdowns, selection menus, and reusable floating class contracts.
export { AppDropdownMenuExplainedItem } from './DropdownMenuExplainedItem';
export { AppDropdownMenu, AppDropdownMenuCheckItem, AppDropdownMenuContent, AppDropdownMenuItem, AppDropdownMenuLabel, AppDropdownMenuSeparator, AppDropdownMenuTrigger, AppSelectionDropdownMenu, AppSelectionDropdownMenuItem } from './DropdownMenu';
export { appFloatingEmptyStateClassName, appFloatingInputClassName, appFloatingItemClassName, appFloatingListClassName, appFloatingMetaBadgeClassName, appFloatingOverlayClassName, appFloatingSectionHeaderClassName, appFloatingStateSurfaceClassName, appFloatingSurfaceClassName, appFloatingToolbarClassName, appFloatingWorkspaceClassName, appFloatingWorkspaceFormClassName, appFloatingWorkspaceHeaderClassName, appFloatingWorkspaceInputClassName, appFloatingWorkspaceItemClassName, appFloatingWorkspaceItemContextClassName, appFloatingWorkspaceItemHeadingClassName, appFloatingWorkspaceItemMetaClassName, appFloatingWorkspaceItemSummaryClassName, appFloatingWorkspaceItemTitleClassName, appFloatingWorkspaceListClassName, appFloatingWorkspacePreviewClassName, appFloatingWorkspaceSidebarClassName, appFloatingWorkspaceStateClassName, appFloatingWorkspaceTitleClassName } from './FloatingSurface';
export { appShelllessActionBarClassName, appShelllessControlClassName, appShelllessInputClassName, appShelllessSurfaceClassName } from './ShelllessSurface';

// Workbench list and inspector patterns: shared desktop structure, not settings-specific.
export { AppListSectionHeader, AppListSurface } from './ListSurface';
export { ActionHelpCard, type ActionHelpCardCopy } from './ActionHelpCard';
export { InspectorSection } from './InspectorSection';
export {
  InspectorList,
  inspectorListDividerBorderClassName,
  InspectorListHeading,
  InspectorListRow,
  inspectorDefinitionListClassName,
  inspectorDefinitionTermClassName,
  inspectorDefinitionValueClassName,
  inspectorListBodyClassName,
  inspectorListDividerClassName,
  inspectorListDividerLineClassName,
  inspectorListHeadingClassName,
  inspectorListInsetClassName,
  inspectorListInsetPaddingClassName,
  inspectorListMetaClassName,
  inspectorListTopDividerClassName,
  inspectorListTitleClassName,
  inspectorPanelSectionClassName
} from './InspectorList';
export { NodeBrowseList, type NodeBrowseListItem } from './NodeBrowseList';
export { appSurfaceControlClassName } from './SurfaceControl';
export { ObjectConfigPathButton, ObjectConfigPathControl } from './ObjectConfigTable';
export { shouldVirtualizeList, VirtualListSurface, type VirtualListRenderMeta } from './VirtualListSurface';
export { PanelScaleSurface } from './PanelScaleSurface';

// Review patterns: action hierarchy consumers for desktop review and companion review shell.
export { ContinueReadingAction, FsrsRevealAction, ReadingReviewActions, ReviewCompleteAction, ResumeReviewAction, ReviewGradeActions } from './ReviewActionControls';
export { ReviewActionBar } from './ReviewActionBar';

// Settings patterns: shared only because settings pages reuse them; do not treat as generic controls.
export { SettingsNavigation, SettingsNavigationBrand, SettingsNavigationGroup, SettingsNavigationItem } from './SettingsNavigation';
export { SETTINGS_ACTION_TABLE_EXTERNAL_LIBRARY_COLUMNS_CLASS_NAME, SETTINGS_ACTION_TABLE_IMPORT_SOURCE_COLUMNS_CLASS_NAME, settingsActionTableAddButtonClassName, settingsActionTableClassName, settingsActionTableHeaderClassName, settingsActionTableRowClassName } from './SettingsActionTable';
export { SETTINGS_ACTION_BUTTON_WIDTH_CLASS_NAME, SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME, SETTINGS_COMPOUND_CONTROL_WIDTH_CLASS_NAME, SETTINGS_INPUT_WIDTH_CLASS_NAME, SETTINGS_INPUT_VALUE_WIDTH_CLASS_NAME, SETTINGS_PATH_BUTTON_WIDTH_CLASS_NAME, SETTINGS_PATH_FIELD_WIDTH_CLASS_NAME, SETTINGS_RANGE_WIDTH_CLASS_NAME, SETTINGS_SELECT_WIDTH_CLASS_NAME, SETTINGS_SURFACE_SIDEBAR_GRID_CLASS_NAME, SETTINGS_VALUE_WIDTH_CLASS_NAME, SettingsButton, SettingsControlSlot, SettingsRow, SettingsSection, settingsButtonClassName, settingsColorSwatchClassName, settingsCompactButtonClassName, settingsCompactFieldClassName, settingsCompactUtilityIconButtonClassName, settingsControlValueClassName, settingsFieldClassName, settingsHotkeyChipClassName, settingsHotkeyChipClearClassName, settingsHotkeyRowClassName, settingsHotkeySearchFieldClassName, settingsHotkeySearchPanelClassName, settingsIconGridButtonClassName, settingsPaletteButtonClassName, settingsPickerTrackClassName, settingsRangeClassName, settingsReadOnlyFieldClassName, settingsResetButtonClassName, settingsSelectableOptionClassName, settingsSidebarBadgeClassName, settingsSidebarItemClassName, settingsSwitchClassName, settingsSwitchKnobClassName, settingsUtilityIconButtonClassName, settingsValueBoxClassName } from './SettingsLayout';
export { SettingsFlow, SettingsFlowItem } from './SettingsFlow';

export { SettingsSegmentedControl, SettingsSegmentedRow } from './SettingsSegmentedControl';
export { SettingsChoiceMatrix } from './SettingsChoiceMatrix';
export { SettingsEmptyState, SettingsErrorState, SettingsLoadingState, SettingsStateAction } from './SettingsStateSurface';
export { settingsDialogSurfaceClassName, settingsNestedDialogSurfaceClassName, settingsPopoverSurfaceClassName } from './SettingsDialogSurface';
export { FloatingBar } from './FloatingBar';

import { DESKTOP_GLOBAL_CAPTURE_ACTION } from '../../../shared/commands/desktopGlobalCaptureAction';
import { APP_COMMAND_IDS } from '../../../shared/commands/ids';
import { isFeaturePreviewVisible, isInternalFeaturePreviewBuild } from '../../../shared/config/featurePreviews';
import { isWorkspaceGlobalCaptureAvailable } from '../../../shared/platform/desktopHostCapabilities';
import { isDesktopRuntime } from '../../../shared/platform/runtime';

import type { WorkspaceRailItemConfig } from './workspaceRailSettings';

const SUPER_MEMO_RAIL_ITEM_ID = 'system.import-supermemo';
export const FEED_RAIL_ITEM_ID = 'system.feed';
export const STRUCTURE_VIEW_RAIL_ITEM_ID = 'system.structure-view';

export function isWorkspaceRailItemAvailable(item: WorkspaceRailItemConfig) {
  if (item.commandId === APP_COMMAND_IDS.openLocalFile) return isDesktopRuntime();
  if (item.commandId === DESKTOP_GLOBAL_CAPTURE_ACTION.id) return isWorkspaceGlobalCaptureAvailable();
  if (item.id === FEED_RAIL_ITEM_ID) return isDesktopRuntime();
  if (item.id === STRUCTURE_VIEW_RAIL_ITEM_ID) return isDesktopRuntime() && isFeaturePreviewVisible('structureView');
  return item.id !== SUPER_MEMO_RAIL_ITEM_ID || (isInternalFeaturePreviewBuild() && isDesktopRuntime());
}

export const DEFAULT_WORKSPACE_RAIL_ITEMS: WorkspaceRailItemConfig[] = [
  {
    id: 'system.import-file',
    commandId: APP_COMMAND_IDS.importSingleFile,
    section: 'top',
    order: 0,
    visible: true,
    source: 'system',
    iconId: 'FileUp'
  },
  {
    id: 'system.import-clipboard',
    commandId: APP_COMMAND_IDS.clipboardImport,
    section: 'top',
    order: 1,
    visible: true,
    source: 'system',
    iconId: 'ClipboardPlus'
  },
  {
    id: 'system.immersive-reading',
    commandId: APP_COMMAND_IDS.toggleImmersiveMode,
    section: 'top',
    order: 2,
    visible: true,
    source: 'system',
    iconId: 'BookOpen'
  },
  {
    id: FEED_RAIL_ITEM_ID,
    commandId: APP_COMMAND_IDS.toggleFeedView,
    section: 'top',
    order: 3,
    visible: true,
    source: 'system',
    iconId: 'Rss',
    labelOverride: 'desktop.command.toggleFeedView'
  },
  {
    id: STRUCTURE_VIEW_RAIL_ITEM_ID,
    commandId: APP_COMMAND_IDS.toggleStructureView,
    section: 'top',
    order: 4,
    visible: true,
    source: 'system',
    iconId: 'StructureView',
    labelOverride: 'desktop.command.structureView'
  },
  {
    id: 'system.global-capture',
    commandId: DESKTOP_GLOBAL_CAPTURE_ACTION.id,
    section: 'top',
    order: 5,
    visible: true,
    source: 'system',
    iconId: DESKTOP_GLOBAL_CAPTURE_ACTION.iconId
  },
  {
    id: 'system.open-file',
    commandId: APP_COMMAND_IDS.openLocalFile,
    section: 'top',
    order: 6,
    visible: true,
    source: 'system',
    iconId: 'FileSymlink'
  },
  {
    id: 'system.review-statistics',
    commandId: APP_COMMAND_IDS.openReviewCalendar,
    section: 'top',
    order: 7,
    visible: true,
    source: 'system',
    iconId: 'ChartNoAxesColumnIncreasing',
    labelOverride: 'desktop.command.openReviewCalendar'
  },
  {
    id: 'system.workspace-search',
    commandId: APP_COMMAND_IDS.openWorkspaceSearch,
    section: 'top',
    order: 8,
    visible: true,
    source: 'system',
    iconId: 'Search'
  },
  {
    id: 'system.command-palette',
    commandId: APP_COMMAND_IDS.openCommandPalette,
    section: 'top',
    order: 9,
    visible: true,
    source: 'system',
    iconId: 'SquareChevronRight'
  },
  {
    id: 'system.material-history',
    commandId: APP_COMMAND_IDS.openMaterialHistory,
    section: 'top',
    order: 10,
    visible: true,
    source: 'system',
    iconId: 'Clock',
    labelOverride: 'desktop.command.openMaterialHistory'
  },
  {
    id: SUPER_MEMO_RAIL_ITEM_ID,
    commandId: APP_COMMAND_IDS.importSuperMemo,
    section: 'top',
    order: 11,
    visible: true,
    source: 'system',
    iconId: 'DatabaseBackup',
    labelOverride: 'desktop.command.importSuperMemo'
  },
  {
    id: 'system.feedback',
    commandId: APP_COMMAND_IDS.sendFeedback,
    section: 'bottom',
    order: 0,
    visible: true,
    source: 'system',
    iconId: 'MessageSquareExclamationPoint'
  },
  {
    id: 'system.appearance-mode',
    commandId: APP_COMMAND_IDS.toggleBaseColorMode,
    section: 'bottom',
    order: 1,
    visible: true,
    source: 'system',
    iconId: 'Sun',
    labelOverride: 'desktop.command.cycleAppearanceMode'
  },
  {
    id: 'fixed.review',
    commandId: APP_COMMAND_IDS.startStudyMode,
    section: 'fixed',
    order: 0,
    visible: true,
    source: 'system',
    iconId: 'GraduationCap',
    locked: true
  },
  {
    id: 'fixed.settings',
    commandId: APP_COMMAND_IDS.openSettings,
    section: 'fixed',
    order: 1,
    visible: true,
    source: 'system',
    iconId: 'Settings',
    locked: true
  }
];

export const WORKSPACE_RAIL_COMMAND_LABELS: Record<string, string> = {
  [APP_COMMAND_IDS.openWorkspaceSearch]: 'Search',
  [APP_COMMAND_IDS.openCommandPalette]: 'Command Palette',
  [APP_COMMAND_IDS.importSingleFile]: 'Import',
  [APP_COMMAND_IDS.clipboardImport]: 'Import from Clipboard',
  [APP_COMMAND_IDS.toggleImmersiveMode]: 'Reading Mode',
  [APP_COMMAND_IDS.sendFeedback]: 'Send Feedback',
  [APP_COMMAND_IDS.toggleBaseColorMode]: 'Appearance Mode',
  [APP_COMMAND_IDS.startStudyMode]: 'Study',
  [APP_COMMAND_IDS.openReviewCalendar]: 'Open review statistics',
  [APP_COMMAND_IDS.toggleFeedView]: 'Open Feed',
  [APP_COMMAND_IDS.toggleStructureView]: 'Structure View',
  [APP_COMMAND_IDS.openSettings]: 'Settings'
};

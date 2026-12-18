import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';

export const NATIVE_FOLDER_LIST_SORT_COMMAND_REGISTRY = [
  { command: NATIVE_COMMANDS.loadFolderListSortMemory, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.saveFolderListSortMemory, route: 'storage', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.loadFolderListViews, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.saveFolderListView, route: 'storage', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.saveFolderListViewLook, route: 'storage', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.loadFolderListImages, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.loadFolderListSchedule, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.manageFolderListView, route: 'storage', capability: 'settingsMutation' },
] as const;

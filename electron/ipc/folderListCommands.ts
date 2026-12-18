import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { loadFolderListSortMemory, saveFolderListSortMemory } from '../database/folderListSortMemory.js';
import {
  loadFolderListImages, loadFolderListSchedule, loadFolderListViews, manageFolderListView, saveFolderListView,
  saveFolderListViewLook
} from '../database/folderListViews.js';

import { asString } from './commandParsers.js';

export function handleFolderListCommand(command: string, args: Record<string, unknown>) {
  if (command === NATIVE_COMMANDS.loadFolderListSortMemory) return loadFolderListSortMemory(asString(args.libraryScope, 'libraryScope'));
  if (command === NATIVE_COMMANDS.saveFolderListSortMemory) return saveFolderListSortMemory(args);
  if (command === NATIVE_COMMANDS.loadFolderListViews) return loadFolderListViews(asString(args.libraryScope, 'libraryScope'));
  if (command === NATIVE_COMMANDS.saveFolderListView) return saveFolderListView(args);
  if (command === NATIVE_COMMANDS.saveFolderListViewLook) return saveFolderListViewLook(args);
  if (command === NATIVE_COMMANDS.loadFolderListImages) return loadFolderListImages(args);
  if (command === NATIVE_COMMANDS.loadFolderListSchedule) return loadFolderListSchedule(args);
  if (command === NATIVE_COMMANDS.manageFolderListView) return manageFolderListView(args);
  return undefined;
}

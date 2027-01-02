import { DESKTOP_REMINDER_OPEN_FLOW } from '../../../../lib/platform/nativeReminderContract';
import { APP_COMMAND_IDS } from '../../../shared/commands/ids';

import { closeFeedView, isLibraryCovered } from './feedViewStore';

/**
 * Commands whose result only shows in the library workspace, so Feed steps aside before they run.
 * Global tools (search, command palette, history, settings, imports, layout toggles) keep Feed open;
 * picking a library item from them leaves Feed through node navigation instead.
 */
const FEED_LEAVING_COMMAND_IDS: ReadonlySet<string> = new Set([
  APP_COMMAND_IDS.toggleImmersiveMode,
  APP_COMMAND_IDS.startStudyMode,
  DESKTOP_REMINDER_OPEN_FLOW,
  APP_COMMAND_IDS.openNotes,
  APP_COMMAND_IDS.openTrash,
  APP_COMMAND_IDS.openGuidedSample,
  APP_COMMAND_IDS.openLocalFile,
  APP_COMMAND_IDS.createFolder,
  APP_COMMAND_IDS.createTopic,
  APP_COMMAND_IDS.createItem,
  APP_COMMAND_IDS.createVirtualFolder
]);

/**
 * Fresh-state and contextual commands that target the hidden Main workspace/editor behind Feed
 * and therefore must not bypass palette availability checks while Feed is open.
 */
const FEED_BLOCKED_MAIN_COMMAND_IDS: ReadonlySet<string> = new Set([
  APP_COMMAND_IDS.goBack,
  APP_COMMAND_IDS.goForward,
  APP_COMMAND_IDS.goParent,
  APP_COMMAND_IDS.goToLastChild,
  APP_COMMAND_IDS.undo,
  APP_COMMAND_IDS.redo,
  APP_COMMAND_IDS.reviewSourceUpdate
]);

export function isFeedLeavingCommand(commandId: string) {
  return FEED_LEAVING_COMMAND_IDS.has(commandId);
}

export function isCommandBlockedInFeed(commandId: string) {
  return isLibraryCovered() && FEED_BLOCKED_MAIN_COMMAND_IDS.has(commandId);
}

export function leaveFeedForCommand(commandId: string) {
  if (isFeedLeavingCommand(commandId)) closeFeedView();
}

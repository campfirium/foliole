import { DESKTOP_REMINDER_OPEN_FLOW } from '../../../../lib/platform/nativeReminderContract';
import { APP_COMMAND_IDS } from '../../../shared/commands/ids';

import { closeFeedView } from './feedViewStore';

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

export function isFeedLeavingCommand(commandId: string) {
  return FEED_LEAVING_COMMAND_IDS.has(commandId);
}

export function leaveFeedForCommand(commandId: string) {
  if (isFeedLeavingCommand(commandId)) closeFeedView();
}

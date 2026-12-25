import type { BrowserWindow } from 'electron';

import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import {
  dismissReadwiseFolderImportNotice,
  shouldShowReadwiseFolderImportNotice
} from '../database/readwiseFolderImportNotice.js';
import { refreshKeepImportMonitorFromSettings } from '../import/keepImportMonitor.js';
import { refreshReadwiseApiScheduler } from '../import/readwiseApiScheduler.js';
import { previewReadwiseSourceCutover, runReadwiseSourceCutover } from '../import/readwiseSourceCutover.js';

import { notifyWorkspaceContentChanged } from './workspaceContentChangedEvents.js';

export async function handleReadwiseCutoverCommand(
  command: string,
  args: Record<string, unknown>,
  window: BrowserWindow | null = null
) {
  if (command === NATIVE_COMMANDS.previewReadwiseSourceCutover) {
    return previewReadwiseSourceCutover({ countUnrecognized: args.count_unrecognized === true });
  }
  if (command === NATIVE_COMMANDS.loadReadwiseFolderImportNotice) {
    return { visible: shouldShowReadwiseFolderImportNotice() };
  }
  if (command === NATIVE_COMMANDS.dismissReadwiseFolderImportNotice) {
    dismissReadwiseFolderImportNotice();
    return null;
  }
  if (command !== NATIVE_COMMANDS.runReadwiseSourceCutover) return undefined;
  const result = await runReadwiseSourceCutover({
    onMigrationStarted: refreshKeepImportMonitorFromSettings,
    window
  });
  if (result.status === 'completed') {
    await refreshKeepImportMonitorFromSettings();
    await refreshReadwiseApiScheduler();
    notifyWorkspaceContentChanged();
  }
  return result;
}

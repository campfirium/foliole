import {
  FOLDER_LIST_SCHEDULE_MAX_NODES,
  type FolderListSchedule
} from '../../../../lib/platform/folderListViewContract';
import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

/** Reads when topics were handled and are planned again; null when this runtime keeps that on the nodes themselves. */
export async function loadFolderListSchedule(nodeIds: readonly string[]): Promise<FolderListSchedule | null> {
  const invoke = getRuntimeInvoke();
  if (!invoke) return null;
  const parts: Promise<FolderListSchedule>[] = [];
  for (let start = 0; start < nodeIds.length; start += FOLDER_LIST_SCHEDULE_MAX_NODES) {
    const part = nodeIds.slice(start, start + FOLDER_LIST_SCHEDULE_MAX_NODES);
    parts.push(invoke(NATIVE_COMMANDS.loadFolderListSchedule, { nodeIds: part }));
  }
  return Object.assign({}, ...await Promise.all(parts)) as FolderListSchedule;
}

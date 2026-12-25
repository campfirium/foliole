import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import type { LinkPanelArticle, LinkPanelSaveStatus } from '../../../../lib/platform/nativeWebPageRuleContract';

import { getRuntimeInvoke } from '../runtimeInvoke';

export async function readLinkPanelArticle(webContentsId: number): Promise<LinkPanelArticle> {
  const invoke = getRuntimeInvoke();
  if (!invoke) return { inLibrary: false, kind: 'none' };
  return invoke(NATIVE_COMMANDS.readLinkPanelArticle, { webContentsId });
}

/** Saves the page a link panel shows to the Inbox, from the page it already loaded. */
export async function saveLinkPanelPage(webContentsId: number): Promise<LinkPanelSaveStatus> {
  const invoke = getRuntimeInvoke();
  if (!invoke) return 'failed';
  return invoke(NATIVE_COMMANDS.saveLinkPanelPage, { webContentsId });
}

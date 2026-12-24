import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type { LinkPanelArticle } from '../../../lib/platform/nativeWebPageRuleContract';

import { getRuntimeInvoke } from './runtimeInvoke';

export async function readLinkPanelArticle(webContentsId: number): Promise<LinkPanelArticle> {
  const invoke = getRuntimeInvoke();
  if (!invoke) return { kind: 'none' };
  return invoke(NATIVE_COMMANDS.readLinkPanelArticle, { webContentsId });
}

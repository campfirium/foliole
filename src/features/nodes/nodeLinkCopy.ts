import { buildNodeLink } from '../../../lib/platform/nodeLink';
import type { Translate } from '../../shared/localization/LocalizationProvider';
import { resolveSystemEntryId } from '../../shared/localization/systemEntryNames';
import { getDemoRuntimeState } from '../../shared/platform/runtime/demoRuntime';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

/** Built-in places such as Inbox have no content of their own, and the web Demo has no library a link could reach. */
export function resolveCopyableNodeLink(nodeId: string | null | undefined): string | null {
  if (!nodeId || resolveSystemEntryId(nodeId) || getDemoRuntimeState().isDemo) return null;
  return buildNodeLink(nodeId);
}

export async function copyNodeLink(nodeId: string | null | undefined, t: Translate) {
  const link = resolveCopyableNodeLink(nodeId);
  if (!link) return;
  try {
    await navigator.clipboard.writeText(link);
    showAppRuntimeNotice(t('desktop.copyLink.copied'), 'success');
  } catch {
    showAppRuntimeNotice(t('desktop.copyLink.failed'), 'error');
  }
}

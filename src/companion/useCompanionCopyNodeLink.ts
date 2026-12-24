import { resolveCopyableNodeLink } from '../features/nodes/nodeLinkCopy';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { writeClipboardText } from '../shared/platform/companion/runtime/textClipboard';

import { useCompanionNotice } from './CompanionNotice';

export function useCompanionCopyNodeLink() {
  const t = useTranslation();
  const notice = useCompanionNotice();
  async function copyLink(nodeId: string) {
    const link = resolveCopyableNodeLink(nodeId);
    if (!link) return;
    try {
      await writeClipboardText(link);
      notice.show(t('companion.link.copied'));
    } catch {
      notice.show(t('desktop.copyLink.failed'));
    }
  }
  return { copyLink: (nodeId: string) => void copyLink(nodeId), notice: notice.element };
}

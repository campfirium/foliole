import { useEffect } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { openAttachmentsFolder } from '../../shared/platform/desktop/attachmentsFolder';
import { requestAppConfirmation } from '../../shared/ui/appConfirmation';
import { consumeWorkspaceRestoreCompletion } from '../../store/workspaceRestoreSession';

const ATTACHMENT_NOTICE_KEYS = {
  other_computer: 'settings.backups.restore.success.otherComputer',
  empty_folder: 'settings.backups.restore.success.emptyAttachments'
} as const;

export function useWorkspaceRestoreCompletionNotice(isWorkspaceHydrated: boolean) {
  const t = useTranslation();
  useEffect(() => {
    if (!isWorkspaceHydrated) return;
    const completion = consumeWorkspaceRestoreCompletion();
    if (!completion) return;
    const restored = t('settings.backups.restore.success.description', { fileName: completion.fileName });
    const title = t('settings.backups.restore.success.title');
    const done = t('settings.backups.restore.success.done');
    if (!completion.attachmentNotice) {
      void requestAppConfirmation({ cancelLabel: null, confirmLabel: done, description: restored, title });
      return;
    }
    void requestAppConfirmation({
      cancelLabel: done,
      confirmLabel: t('settings.backups.restore.success.openAttachments'),
      description: [restored, t(ATTACHMENT_NOTICE_KEYS[completion.attachmentNotice])],
      title
    }).then((open) => {
      if (open) return openAttachmentsFolder();
    }).catch((error) => console.warn('[backup] could not open the Attachments folder', error));
  }, [isWorkspaceHydrated, t]);
}

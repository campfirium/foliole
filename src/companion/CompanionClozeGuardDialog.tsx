import type { ReactNode } from 'react';

import { useTranslation } from '../shared/localization/LocalizationProvider';
import { AppButton, AppDialogActions, AppDialogBody, AppDialogContent, AppDialogDescription, AppDialogOverlay,
  AppDialogPortal, AppDialogTitle, AppNoticeDialog } from '../shared/ui';

export function CompanionClozeGuardDialog(props: {
  disabled: boolean;
  onCancel(): void;
  onConfirm(): void;
  status: ReactNode;
}) {
  const t = useTranslation();
  return <AppNoticeDialog open onOpenChange={open => { if (!open && !props.disabled) props.onCancel(); }}>
    <AppDialogPortal>
      <AppDialogOverlay data-companion-selection-toolbar="true" />
      <AppDialogContent data-companion-selection-toolbar="true" layout="notice"
        onEscapeKeyDown={event => { if (props.disabled) event.preventDefault(); }}>
        <AppDialogTitle>{t('desktop.clozeGuard.title')}</AppDialogTitle>
        <AppDialogBody>
          <AppDialogDescription>{t('desktop.clozeGuard.description')}</AppDialogDescription>
          {props.status}
        </AppDialogBody>
        <AppDialogActions className="flex-wrap">
          <AppButton className="min-h-11 max-w-full py-1.5 leading-snug" disabled={props.disabled} variant="ghost" onClick={props.onCancel}>
            {t('shared.confirm.cancel')}
          </AppButton>
          <AppButton className="min-h-11 max-w-full py-1.5 leading-snug" disabled={props.disabled} onClick={props.onConfirm}>
            {t('desktop.clozeGuard.cloze')}
          </AppButton>
        </AppDialogActions>
      </AppDialogContent>
    </AppDialogPortal>
  </AppNoticeDialog>;
}

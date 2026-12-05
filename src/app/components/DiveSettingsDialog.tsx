import { useId } from 'react';

import { splitDiveLeadDaysLabel, useDiveTargetForm } from '../../features/nodes/model/useDiveTargetForm';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { getDiveRepository } from '../../shared/platform/desktop/diveRepository';
import { logRuntimeError } from '../../shared/platform/runtimeLogging';
import {
  AppButton, AppDialog, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent,
  AppDialogOverlay, AppDialogPortal, AppDialogTitle, AppInput
} from '../../shared/ui';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

function useDesktopDiveTargetForm(diveId: string, onClose: () => void) {
  const t = useTranslation();
  return useDiveTargetForm({
    diveId,
    load: id => requireDiveRepository().loadTarget(id),
    save: (id, target) => requireDiveRepository().saveTarget(id, target),
    onSaved: onClose,
    onError: (action, error) => {
      logRuntimeError(`Dive target ${action} failed`, { area: 'persistence', action: `${action}_dive_target`, error });
      showAppRuntimeNotice(t(action === 'load' ? 'desktop.nodeList.dive.settingsLoadFailed' : 'desktop.nodeList.dive.settingsSaveFailed'));
      if (action === 'load') onClose();
    }
  });
}

function requireDiveRepository() {
  const repository = getDiveRepository();
  if (!repository) throw new Error('Dive repository is unavailable');
  return repository;
}

export function DiveSettingsDialog(props: { diveId: string; diveTitle: string; onClose: () => void }) {
  const t = useTranslation();
  const form = useDesktopDiveTargetForm(props.diveId, props.onClose);
  const formId = useId();
  const { before, after } = splitDiveLeadDaysLabel(days => t('desktop.nodeList.dive.leadDays', { days }));
  return (
    <AppDialog open onOpenChange={(open) => { if (!open) props.onClose(); }}>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent aria-describedby={undefined} className="w-[min(420px,calc(100vw-32px))]" layout="task">
          <AppDialogTitle>{t('desktop.nodeList.dive.settingsTitle', { title: props.diveTitle })}</AppDialogTitle>
          <AppDialogBody>
            <form className="flex flex-col gap-4 text-ui-sm text-foreground" id={formId} noValidate
              onSubmit={form.submit}>
              <label className="flex items-center justify-between gap-3">
                <span>{t('desktop.nodeList.dive.targetDate')}</span>
                <AppInput className="w-44" type="date" value={form.targetDate}
                  onChange={(event) => form.setTargetDate(event.target.value)} />
              </label>
              <div className="flex items-center justify-between gap-3">
                <span>{t('desktop.nodeList.dive.deepDive')}</span>
                <label className="flex items-center gap-2">
                  <span>{before}</span>
                  <AppInput aria-label={t('desktop.nodeList.dive.leadDaysInput')} className="w-20" inputMode="numeric"
                    disabled={!form.targetDate} min={0} step={1} type="number" value={form.leadDays}
                    onChange={(event) => form.setLeadDays(event.target.value)} />
                  <span>{after}</span>
                </label>
              </div>
              <p className="text-foreground/60">{t('desktop.nodeList.dive.leadDaysHelp')}</p>
            </form>
          </AppDialogBody>
          <AppDialogActions>
            {form.canClear ? (
              <AppButton className="mr-auto" onClick={form.clear} type="button" variant="ghost">
                {t('desktop.nodeList.dive.clearTargetDate')}
              </AppButton>
            ) : null}
            <AppDialogClose asChild><AppButton type="button" variant="ghost">{t('common.cancel')}</AppButton></AppDialogClose>
            <AppButton disabled={!form.canSave} form={formId} type="submit" variant="emphasis">
              {t('desktop.nodeList.dive.saveSettings')}
            </AppButton>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

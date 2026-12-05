import { useEffect, useId, useState, type FormEvent } from 'react';

import { DEFAULT_DIVE_LEAD_DAYS, diveTargetSchema, type DiveTarget } from '../../../lib/core/nodes/diveTarget';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { getDiveRepository } from '../../shared/platform/desktop/diveRepository';
import { logRuntimeError } from '../../shared/platform/runtimeLogging';
import {
  AppButton, AppDialog, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent,
  AppDialogOverlay, AppDialogPortal, AppDialogTitle, AppInput
} from '../../shared/ui';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

const DAYS_SLOT = '\u0000';

function useDiveTargetForm(diveId: string, onClose: () => void) {
  const t = useTranslation();
  const [stored, setStored] = useState<DiveTarget | null | undefined>(undefined);
  const [targetDate, setTargetDate] = useState('');
  const [leadDays, setLeadDays] = useState(String(DEFAULT_DIVE_LEAD_DAYS));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    const fail = (error: unknown) => {
      if (!active) return;
      logRuntimeError('Dive target load failed', { area: 'persistence', action: 'load_dive_target', error });
      showAppRuntimeNotice(t('desktop.nodeList.dive.settingsLoadFailed'));
      onClose();
    };
    const repository = getDiveRepository();
    if (!repository) return;
    void repository.loadTarget(diveId).then(target => {
      if (!active) return;
      setStored(target);
      setTargetDate(target?.targetDate ?? '');
      setLeadDays(String(target?.leadDays ?? DEFAULT_DIVE_LEAD_DAYS));
    }).catch(fail);
    return () => { active = false; };
  }, [diveId, onClose, t]);

  const parsed = targetDate
    ? diveTargetSchema.safeParse({ targetDate, leadDays: leadDays.trim() ? Number(leadDays) : Number.NaN })
    : null;
  const save = (target: DiveTarget | null) => {
    const repository = getDiveRepository();
    if (!repository || saving) return;
    setSaving(true);
    void repository.saveTarget(diveId, target).then(onClose).catch((error: unknown) => {
      logRuntimeError('Dive target save failed', { area: 'persistence', action: 'save_dive_target', error });
      showAppRuntimeNotice(t('desktop.nodeList.dive.settingsSaveFailed'));
      setSaving(false);
    });
  };
  return {
    targetDate, setTargetDate, leadDays, setLeadDays,
    canSave: stored !== undefined && !saving && parsed?.success !== false,
    canClear: Boolean(stored) && !saving,
    submit: (event: FormEvent) => {
      event.preventDefault();
      if (stored === undefined || parsed?.success === false) return;
      save(parsed?.data ?? null);
    },
    clear: () => save(null)
  };
}

export function DiveSettingsDialog(props: { diveId: string; diveTitle: string; onClose: () => void }) {
  const t = useTranslation();
  const form = useDiveTargetForm(props.diveId, props.onClose);
  const formId = useId();
  const [before, after] = t('desktop.nodeList.dive.leadDays', { days: DAYS_SLOT }).split(DAYS_SLOT);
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

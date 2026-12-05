import { Calendar, ChevronDown } from 'lucide-react';
import { useId, type ReactNode } from 'react';

import { DEFAULT_DIVE_LEAD_DAYS } from '../../../lib/core/nodes/diveTarget';
import { formatDiveTargetDate, showDiveTargetDatePicker, useDiveTargetForm } from '../../features/nodes/model/useDiveTargetForm';
import { useLocalization, useTranslation } from '../../shared/localization/LocalizationProvider';
import { getDiveRepository } from '../../shared/platform/desktop/diveRepository';
import { logRuntimeError } from '../../shared/platform/runtimeLogging';
import {
  AppButton, AppDialog, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent, AppDialogDescription,
  AppDialogOverlay, AppDialogPortal, AppDialogTitle, AppSwitch
} from '../../shared/ui';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { appInputFocusVisibleClassName } from '../../shared/ui/InputFocus';

const fieldClassName = 'h-8 rounded-md border border-settings-control-border bg-settings-control text-ui-base text-foreground transition-colors hover:border-settings-control-border-hover hover:bg-settings-control-hover';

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
  const { loadTarget, saveTarget } = repository ?? {};
  if (!loadTarget || !saveTarget) throw new Error('Dive repository is unavailable');
  return { loadTarget, saveTarget };
}

function SettingRow(props: { label: string; help: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6">
      <div className="min-w-0">
        <div className="text-ui-base font-medium text-foreground">{props.label}</div>
        <div className="mt-0.5 text-ui-sm text-foreground/60">{props.help}</div>
      </div>
      {props.children}
    </div>
  );
}

function DiveTargetFields({ form }: { form: ReturnType<typeof useDiveTargetForm> }) {
  const disabled = !form.enabled;
  const t = useTranslation();
  const { locale } = useLocalization();
  return (
    <fieldset className={`m-0 flex min-w-0 flex-col gap-4 border-0 p-0 transition-opacity ${disabled ? 'opacity-50' : ''}`} disabled={disabled}>
      <SettingRow help={t('desktop.nodeList.dive.targetDateHelp')} label={t('desktop.nodeList.dive.targetDate')}>
        <span className={`${fieldClassName} relative flex shrink-0 items-center gap-2 pl-2.5 pr-2 has-[:focus-visible]:ring-1 has-[:focus-visible]:ring-ring`}>
          <Calendar aria-hidden="true" className="size-3.5 text-foreground/60" />
          <span className={form.targetDate ? '' : 'text-foreground/45'}>
            {form.targetDate ? formatDiveTargetDate(form.targetDate, locale) : t('desktop.nodeList.dive.chooseDate')}
          </span>
          <ChevronDown aria-hidden="true" className="size-3.5 text-foreground/50" />
          <input aria-label={t('desktop.nodeList.dive.targetDate')}
            className="absolute inset-0 cursor-pointer rounded-md opacity-0 focus:outline-none disabled:cursor-default"
            type="date" value={form.targetDate}
            onChange={(event) => form.setTargetDate(event.target.value)}
            onClick={(event) => showDiveTargetDatePicker(event.currentTarget)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              showDiveTargetDatePicker(event.currentTarget);
            }} />
        </span>
      </SettingRow>
      <SettingRow help={t('desktop.nodeList.dive.durationHelp')} label={t('desktop.nodeList.dive.duration')}>
        <input aria-label={t('desktop.nodeList.dive.duration')}
          className={`${fieldClassName} w-[76px] shrink-0 px-2.5 text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${appInputFocusVisibleClassName}`}
          inputMode="numeric" min={0} step={1} type="number" value={form.leadDays}
          onChange={(event) => form.setLeadDays(event.target.value)} />
      </SettingRow>
    </fieldset>
  );
}

/** The Deep Dive window of one Dive: a switch, a target date and how many days before it Deep Dive starts. */
export function DiveSettingsDialog(props: { diveId: string; onClose: () => void }) {
  const t = useTranslation();
  const form = useDesktopDiveTargetForm(props.diveId, props.onClose);
  const formId = useId();
  return (
    <AppDialog open onOpenChange={(open) => { if (!open) props.onClose(); }}>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent className="w-[min(460px,calc(100vw-32px))]" layout="task">
          <div className="flex shrink-0 items-start justify-between gap-6 px-6 pt-5">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <AppDialogTitle className="text-ui-lg font-medium">{t('desktop.nodeList.dive.deepDive')}</AppDialogTitle>
                <span className="text-ui-sm text-foreground/60">{t('desktop.nodeList.dive.experimental')}</span>
              </div>
              <AppDialogDescription className="mt-2 text-ui-base leading-5">{t('desktop.nodeList.dive.deepDiveSummary')}</AppDialogDescription>
            </div>
            <AppSwitch aria-label={t('desktop.nodeList.dive.deepDive')} checked={form.enabled} className="mt-0.5" disabled={!form.loaded}
              onCheckedChange={form.setEnabled} />
          </div>
          <AppDialogBody className="!pt-5">
            <form className="flex flex-col gap-4" id={formId} noValidate onSubmit={form.submit}>
              <DiveTargetFields form={form} />
              <div className={`flex flex-col gap-2 text-ui-sm leading-5 text-foreground/60 border-t border-[var(--app-floating-divider-color)] pt-4`}>
                <p className="m-0">{t('desktop.nodeList.dive.deepDiveHowItWorks')}</p>
                <p className="m-0">{t('desktop.nodeList.dive.deepDiveStopAnytime')}</p>
                <p className="m-0">{t('desktop.nodeList.dive.deepDiveRecommendedDuration', { days: DEFAULT_DIVE_LEAD_DAYS })}</p>
              </div>
            </form>
          </AppDialogBody>
          <AppDialogActions>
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

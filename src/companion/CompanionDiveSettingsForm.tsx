import { ChevronRight } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

import { DEFAULT_DIVE_LEAD_DAYS } from '../../lib/core/nodes/diveTarget';
import { formatDiveTargetDate, showDiveTargetDatePicker, useDiveTargetForm } from '../features/nodes/model/useDiveTargetForm';
import { useLocalization, useTranslation } from '../shared/localization/LocalizationProvider';
import { loadCompanionDiveTarget, saveCompanionDiveTarget } from '../shared/platform/companion/runtime/companionDiveTarget';
import { logRuntimeError } from '../shared/platform/runtimeLogging';
import { AppSwitch } from '../shared/ui';

import { CompanionBottomSheet } from './CompanionBottomSheet';

const buttonClass = 'min-h-11 w-full rounded px-3 text-sm disabled:opacity-40';

function SettingRow(props: { label: string; help: string; children: ReactNode }) {
  return <div className="flex min-h-14 items-center justify-between gap-4 px-4 py-2">
    <div className="min-w-0">
      <div className="text-[15px] text-foreground">{props.label}</div>
      <div className="mt-0.5 text-xs text-companion-text-secondary">{props.help}</div>
    </div>
    {props.children}
  </div>;
}

/** The phone sheet for one Dive's Deep Dive: the switch sits at the top right, the native date picker sets the target. */
export function CompanionDiveSettingsSheet({ diveId, disabled, onClose }: { diveId: string; disabled: boolean; onClose(): void }) {
  const t = useTranslation();
  const { locale } = useLocalization();
  const [failure, setFailure] = useState<'load' | 'save' | null>(null);
  const form = useDiveTargetForm({
    diveId, load: loadCompanionDiveTarget, save: saveCompanionDiveTarget, onSaved: onClose,
    onError: (action, error) => {
      logRuntimeError(`Dive target ${action} failed`, { area: 'persistence', action: `${action}_dive_target`, error });
      setFailure(action);
    }
  });
  const summaryId = useId();
  return <CompanionBottomSheet open onOpenChange={open => { if (!open) onClose(); }} title={t('desktop.nodeList.dive.deepDive')}
    titleNote={t('desktop.nodeList.dive.experimental')}
    trailingAction={<AppSwitch aria-label={t('desktop.nodeList.dive.deepDive')} aria-describedby={summaryId}
      checked={form.enabled} disabled={disabled || !form.loaded} onCheckedChange={form.setEnabled} />}>
    <form className="space-y-4 pb-2 text-sm" noValidate onSubmit={form.submit}>
      <p className="text-companion-text-secondary" id={summaryId}>{t('desktop.nodeList.dive.deepDiveSummary')}</p>
      {failure && <p role="alert" className="text-error">
        {t(failure === 'load' ? 'desktop.nodeList.dive.settingsLoadFailed' : 'desktop.nodeList.dive.settingsSaveFailed')}</p>}
      <fieldset disabled={!form.enabled}
        className={`m-0 min-w-0 divide-y divide-companion-divider rounded-lg border border-companion-divider bg-companion-base p-0 transition-opacity ${form.enabled ? '' : 'opacity-50'}`}>
        <SettingRow help={t('desktop.nodeList.dive.targetDateHelp')} label={t('desktop.nodeList.dive.targetDate')}>
          <span className="relative flex min-h-11 shrink-0 items-center gap-1 text-companion-text-secondary">
            <span className={form.targetDate ? 'text-foreground' : ''}>
              {form.targetDate ? formatDiveTargetDate(form.targetDate, locale) : t('desktop.nodeList.dive.chooseDate')}</span>
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
            <input aria-label={t('desktop.nodeList.dive.targetDate')} className="absolute inset-0 opacity-0" type="date"
              value={form.targetDate} onChange={event => form.setTargetDate(event.target.value)}
              onClick={event => showDiveTargetDatePicker(event.currentTarget)} />
          </span>
        </SettingRow>
        <SettingRow help={t('desktop.nodeList.dive.durationHelp')} label={t('desktop.nodeList.dive.duration')}>
          <input aria-label={t('desktop.nodeList.dive.duration')} inputMode="numeric" min={0} step={1} type="number"
            className="min-h-11 w-[76px] shrink-0 rounded border border-companion-divider bg-companion-base px-2 text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            value={form.leadDays} onChange={event => form.setLeadDays(event.target.value)} />
        </SettingRow>
      </fieldset>
      <div className="space-y-2 text-xs leading-5 text-companion-text-secondary">
        <p>{t('desktop.nodeList.dive.deepDiveHowItWorks')}</p>
        <p>{t('desktop.nodeList.dive.deepDiveStopAnytime')}</p>
        <p>{t('desktop.nodeList.dive.deepDiveRecommendedDuration', { days: DEFAULT_DIVE_LEAD_DAYS })}</p>
      </div>
      <button className={`${buttonClass} bg-companion-subtle`} type="submit" disabled={disabled || !form.canSave}>
        {t('desktop.nodeList.dive.saveSettings')}</button>
    </form>
  </CompanionBottomSheet>;
}

import { useId, useState } from 'react';

import { splitDiveLeadDaysLabel, useDiveTargetForm } from '../features/nodes/model/useDiveTargetForm';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { loadCompanionDiveTarget, saveCompanionDiveTarget } from '../shared/platform/companion/runtime/companionDiveTarget';
import { logRuntimeError } from '../shared/platform/runtimeLogging';

const buttonClass = 'min-h-11 w-full rounded px-3 text-sm disabled:opacity-40';
const inputClass = 'min-h-11 rounded border border-companion-divider bg-companion-base px-2 disabled:opacity-40';

export function CompanionDiveSettingsForm({ diveId, disabled, onClose }: { diveId: string; disabled: boolean; onClose(): void }) {
  const t = useTranslation();
  const [failure, setFailure] = useState<'load' | 'save' | null>(null);
  const form = useDiveTargetForm({
    diveId, load: loadCompanionDiveTarget, save: saveCompanionDiveTarget, onSaved: onClose,
    onError: (action, error) => {
      logRuntimeError(`Dive target ${action} failed`, { area: 'persistence', action: `${action}_dive_target`, error });
      setFailure(action);
    }
  });
  const leadId = useId();
  const { before, after } = splitDiveLeadDaysLabel(days => t('desktop.nodeList.dive.leadDays', { days }));
  return <form className="space-y-4 py-2 text-sm" noValidate onSubmit={form.submit}>
    {failure && <p role="alert" className="text-error">
      {t(failure === 'load' ? 'desktop.nodeList.dive.settingsLoadFailed' : 'desktop.nodeList.dive.settingsSaveFailed')}</p>}
    <label className="flex flex-wrap items-center justify-between gap-3">
      <span>{t('desktop.nodeList.dive.targetDate')}</span>
      <input className={`${inputClass} w-44`} type="date" value={form.targetDate}
        onChange={event => form.setTargetDate(event.target.value)} />
    </label>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span id={leadId}>{t('desktop.nodeList.dive.deepDive')}</span>
      <label className="flex items-center gap-2" aria-describedby={leadId}>
        <span>{before}</span>
        <input aria-label={t('desktop.nodeList.dive.leadDaysInput')} className={`${inputClass} w-20`} inputMode="numeric"
          disabled={!form.targetDate} min={0} step={1} type="number" value={form.leadDays}
          onChange={event => form.setLeadDays(event.target.value)} />
        <span>{after}</span>
      </label>
    </div>
    <p className="text-companion-text-secondary">{t('desktop.nodeList.dive.leadDaysHelp')}</p>
    <button className={`${buttonClass} bg-companion-subtle`} type="submit" disabled={disabled || !form.canSave}>
      {t('desktop.nodeList.dive.saveSettings')}</button>
    {form.canClear && <button className={`${buttonClass} text-companion-text-secondary`} type="button" disabled={disabled}
      onClick={form.clear}>{t('desktop.nodeList.dive.clearTargetDate')}</button>}
  </form>;
}

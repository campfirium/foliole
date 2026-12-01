import { useState } from 'react';

import { useTranslation } from '../shared/localization/LocalizationProvider';

import {
  saveCompanionPageTapLayout, saveCompanionReadingMode, useCompanionPageTapLayout, useCompanionReadingMode,
  type CompanionPageTapLayout, type CompanionReadingMode
} from './companionReadingMode';

const MODES: readonly CompanionReadingMode[] = ['continuous', 'paged'];
const TAP_LAYOUTS: readonly { value: CompanionPageTapLayout; label: 'sides' | 'singleHand' }[] = [
  { value: 'sides', label: 'sides' }, { value: 'single-hand', label: 'singleHand' }
];

function ChoiceGroup(props: {
  legend: string; options: readonly { key: string; label: string; selected: boolean; choose(): void }[];
}) {
  return <fieldset className="py-4">
    <legend className="text-sm font-medium text-foreground">{props.legend}</legend>
    <div className="grid grid-cols-2 gap-2">
      {props.options.map(option => <button
        aria-pressed={option.selected}
        className={`min-h-11 rounded-md border px-3 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-companion-accent ${option.selected
          ? 'border-companion-accent bg-companion-accent-soft text-companion-accent'
          : 'border-companion-divider text-foreground active:bg-companion-subtle/80'}`}
        key={option.key}
        onClick={option.choose}
        type="button"
      >{option.label}</button>)}
    </div>
  </fieldset>;
}

export function CompanionReadingModeControl() {
  const t = useTranslation();
  const mode = useCompanionReadingMode();
  const tapLayout = useCompanionPageTapLayout();
  const [saveError, setSaveError] = useState(false);
  return <>
    <ChoiceGroup legend={t('companion.reading.mode')} options={MODES.map(option => ({
      key: option, label: t(`companion.reading.mode.${option}`), selected: mode === option,
      choose: () => setSaveError(!saveCompanionReadingMode(option))
    }))} />
    {mode === 'paged' ? <ChoiceGroup legend={t('companion.reading.pageTap')} options={TAP_LAYOUTS.map(option => ({
      key: option.value, label: t(`companion.reading.pageTap.${option.label}`), selected: tapLayout === option.value,
      choose: () => setSaveError(!saveCompanionPageTapLayout(option.value))
    }))} /> : null}
    {saveError ? <p className="py-2 text-sm text-error" role="alert">{t('companion.reading.font.saveError')}</p> : null}
  </>;
}

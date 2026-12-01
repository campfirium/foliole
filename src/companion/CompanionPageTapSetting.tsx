import { useId, useState } from 'react';

import { useTranslation } from '../shared/localization/LocalizationProvider';
import { settingsTouchChoiceButtonClassName, settingsTouchChoiceGroupClassName } from '../shared/ui/settingsTouchChoiceStyles';

import { saveCompanionPageTapLayout, useCompanionPageTapLayout, type CompanionPageTapLayout } from './companionReadingMode';

const LAYOUTS: readonly CompanionPageTapLayout[] = ['sides', 'top-bottom'];

export function CompanionPageTapSetting() {
  const t = useTranslation();
  const current = useCompanionPageTapLayout();
  const [saveError, setSaveError] = useState(false);
  const titleId = useId();
  return <div aria-labelledby={titleId} className="border-b border-companion-divider py-[15px] last:border-b-0" role="group">
    <span className="block text-[16px] font-medium leading-5 text-foreground" id={titleId}>{t('companion.reading.pageTap')}</span>
    <div className={`mt-3 ${settingsTouchChoiceGroupClassName}`}>
      {LAYOUTS.map(layout => <button aria-pressed={current === layout}
        className={settingsTouchChoiceButtonClassName(current === layout)} key={layout}
        onClick={() => setSaveError(!saveCompanionPageTapLayout(layout))} type="button">
        {t(layout === 'sides' ? 'companion.reading.pageTap.sides' : 'companion.reading.pageTap.topBottom')}
      </button>)}
    </div>
    {saveError ? <p className="mt-3 text-sm text-error" role="alert">{t('companion.reading.font.saveError')}</p> : null}
  </div>;
}

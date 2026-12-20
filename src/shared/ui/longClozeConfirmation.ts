import { getStoredAppLocale } from '../localization/appLanguage';
import { translate } from '../localization/translations';

import { requestAppConfirmation } from './appConfirmation';

/** Asks before an image or formula cloze turns a long topic into its question; false leaves everything as it was. */
export function confirmLongClozeFront() {
  const locale = getStoredAppLocale();
  return requestAppConfirmation({
    title: translate(locale, 'desktop.clozeGuard.title'),
    description: translate(locale, 'desktop.clozeGuard.description'),
    confirmLabel: translate(locale, 'desktop.clozeGuard.cloze')
  });
}

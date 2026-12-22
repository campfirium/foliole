import { app } from 'electron';

import { STARTUP_RECOVERY_COPY } from '../lib/core/localization/startupRecoveryCopy.js';
import { isExplicitSimplifiedChineseLanguageTag } from '../lib/core/localization/systemLanguage.js';

export function loadStartupDialogCopy() {
  const chinese = isExplicitSimplifiedChineseLanguageTag(app.getLocale());
  return {
    copy: STARTUP_RECOVERY_COPY[chinese ? 'zh-Hans' : 'en'],
    formatDate: (date: string) => new Intl.DateTimeFormat(chinese ? 'zh-CN' : 'en-US',
      { dateStyle: chinese ? 'long' : 'medium', timeStyle: 'short' }).format(new Date(date))
  };
}

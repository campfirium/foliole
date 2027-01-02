import type { RegisteredAppLocale } from '../../../../lib/core/localization/appLocaleRegistry';
import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

/** The website's changelog can only be read through the desktop app; other hosts get null. */
export function getChangelogRepository() {
  const invoke = getRuntimeInvoke();
  return invoke ? {
    fetch: (locale: RegisteredAppLocale) => invoke(NATIVE_COMMANDS.loadChangelog, { locale, source: 'network' }),
    loadSaved: (locale: RegisteredAppLocale) => invoke(NATIVE_COMMANDS.loadChangelog, { locale, source: 'saved' })
  } : null;
}

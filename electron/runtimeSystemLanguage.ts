import { resolveRegisteredAppLocale } from '../lib/core/localization/appLocaleRegistry.js';
import { readPrimaryLanguage } from '../lib/core/localization/systemLanguage.js';

interface PreferredSystemLanguagesSource {
  getPreferredSystemLanguages: () => string[];
}

export const RUNTIME_SYSTEM_LANGUAGE_ENV_KEY = 'FOLIOLE_SYSTEM_LANGUAGE';

export function publishRuntimeSystemLanguage(
  source: PreferredSystemLanguagesSource,
  env: NodeJS.ProcessEnv = process.env
) {
  const language = readPrimaryLanguage(source.getPreferredSystemLanguages()).trim();
  env[RUNTIME_SYSTEM_LANGUAGE_ENV_KEY] = language;
  return language;
}

/** The app locale of the system language, for content the main process names itself. */
export function resolveRuntimeSystemAppLocale(env: NodeJS.ProcessEnv = process.env) {
  const language = env[RUNTIME_SYSTEM_LANGUAGE_ENV_KEY]?.trim();
  return (language ? resolveRegisteredAppLocale(readPrimaryLanguage([language])) : null) ?? 'en';
}

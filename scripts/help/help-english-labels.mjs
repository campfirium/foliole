import { EN_TRANSLATIONS } from '../../src/shared/localization/locales/en.ts';
import { defaultSystemEntryDisplayName } from '../../src/shared/localization/systemEntryNames.ts';

/** The English interface name a `[[ui:key]]` or `[[sys:id]]` reference stands for. */
export function readEnglishLabel(ref) {
  const [, kind, key] = ref.match(/^(ui|sys):(.+)$/u) ?? [];
  const label = kind === 'sys' ? defaultSystemEntryDisplayName('en', key) : EN_TRANSLATIONS[key];
  if (!label) throw new Error(`No English interface name for "${ref}"`);
  return label.replace(/\s*(?:\.\.\.|…)$/u, '');
}

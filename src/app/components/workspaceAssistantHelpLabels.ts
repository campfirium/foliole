import {
  AIDE_HELP_COPY_KEYS,
  AIDE_HELP_SYSTEM_ENTRY_IDS
} from '../../../lib/core/assistant/generated/aideHelpLabelRefs';
import type { NativeAssistantHelpLabels } from '../../../lib/platform/nativeAssistantContract';
import { getStoredAppLocale } from '../../shared/localization/appLanguage';
import { getCustomCopyOverrides } from '../../shared/localization/customCopyOverrides';
import {
  defaultSystemEntryDisplayName,
  resolveSystemEntryDisplayName,
  type SystemEntryId
} from '../../shared/localization/systemEntryNames';
import { translate, type TranslationKey } from '../../shared/localization/translations';

// Typed against the catalogs so removing or renaming a key the help names fails type checking.
const COPY_KEYS: readonly TranslationKey[] = AIDE_HELP_COPY_KEYS;
const SYSTEM_ENTRY_IDS: readonly SystemEntryId[] = AIDE_HELP_SYSTEM_ENTRY_IDS;

/** The interface names Aide's help mentions, as this window shows them now, including the person's own wording. */
export function readAssistantHelpLabels(): NativeAssistantHelpLabels {
  const locale = getStoredAppLocale();
  const custom = getCustomCopyOverrides(locale);
  return Object.fromEntries([
    ...COPY_KEYS.map((key) => [`ui:${key}`, {
      current: trimEllipsis(custom[key] ?? translate(locale, key)),
      english: trimEllipsis(translate('en', key))
    }]),
    ...SYSTEM_ENTRY_IDS.map((id) => [`sys:${id}`, {
      current: resolveSystemEntryDisplayName(locale, id),
      english: defaultSystemEntryDisplayName('en', id)
    }])
  ]);
}

function trimEllipsis(label: string) {
  return label.replace(/\s*(?:\.\.\.|…)$/u, '');
}

import { parseSyncGroupJoinMode, type SyncGroupJoinMode } from '../../../lib/platform/syncGroupJoinMode';
import type { Translate } from '../localization/LocalizationProvider';

import { requestAppChoice, type AppChoiceOptions } from './appChoice';
import { requestAppConfirmation, requestAppTextInput } from './appConfirmation';

export async function chooseSyncGroupJoinMode(
  t: Translate, groupName: string, { allowGroupOverwrite = true, backsUpLibrary = true } = {}
): Promise<SyncGroupJoinMode | null> {
  const choices: AppChoiceOptions['choices'] = [
    { value: 'merge', label: t('syncGroup.join.mode.merge'), tone: 'primary' },
    { value: 'use-group', label: t('syncGroup.join.mode.useGroup') }
  ];
  const choice = await requestAppChoice({
    title: t('syncGroup.join.mode.title'),
    description: t(backsUpLibrary ? 'syncGroup.join.mode.description' : 'syncGroup.join.mode.phoneDescription'),
    ...(allowGroupOverwrite ? {
      moreLabel: t('syncGroup.join.mode.more'),
      choices: [...choices, { value: 'overwrite', label: t('syncGroup.join.mode.overwrite'), tone: 'danger' as const }]
    } : { choices })
  });
  const mode = choice === null ? null : parseSyncGroupJoinMode(choice);
  if (mode === 'use-group') return await confirmReplacement(t, backsUpLibrary) ? mode : null;
  if (mode !== 'overwrite') return mode;
  return await confirmGroupOverwrite(t, groupName) ? mode : null;
}

/** Replacing this library is asked once more; a phone keeps no copy of what it replaces. */
function confirmReplacement(t: Translate, backsUpLibrary: boolean) {
  return requestAppConfirmation({
    title: t('syncGroup.join.mode.useGroup'),
    description: t(backsUpLibrary ? 'syncGroup.join.useGroup.desktopConfirm' : 'syncGroup.join.useGroup.phoneConfirm'),
    confirmLabel: t('syncGroup.join.mode.useGroup')
  });
}

async function confirmGroupOverwrite(t: Translate, groupName: string) {
  const first = await requestAppConfirmation({
    title: t('syncGroup.join.overwrite.confirmTitle'),
    description: t('syncGroup.join.overwrite.confirmDescription')
  });
  if (!first) return false;
  const typed = await requestAppTextInput({
    title: t('syncGroup.join.overwrite.finalTitle'),
    description: [t('syncGroup.join.overwrite.finalDescription'), t('syncGroup.join.overwrite.finalWarning'),
      t('syncGroup.join.overwrite.typeName', { name: groupName })],
    inputLabel: t('syncGroup.join.overwrite.typeNameLabel'),
    placeholder: groupName,
    requiredValue: groupName,
    confirmLabel: t('syncGroup.join.overwrite.finalConfirm')
  });
  return typed !== null;
}

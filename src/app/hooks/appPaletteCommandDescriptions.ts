import type { AppCommandId } from '../../shared/commands/ids';
import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import type { Translate } from '../../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../../shared/localization/translations';

// Only commands whose title alone does not explain the effect get a description.
const COMMAND_DESCRIPTION_KEYS: Partial<Record<AppCommandId, TranslationKey>> = {
  [APP_COMMAND_IDS.repairTable]: 'desktop.command.repairTable.description',
  [APP_COMMAND_IDS.clipboardImport]: 'desktop.command.importClipboard.description'
};

export function localizePaletteCommandDescription(id: string, t: Translate): string | undefined {
  const key = COMMAND_DESCRIPTION_KEYS[id as AppCommandId];
  return key ? t(key) : undefined;
}

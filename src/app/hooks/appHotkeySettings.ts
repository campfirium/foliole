import type {
  HotkeySettingItem,
  HotkeyUpdateResult
} from '../../features/settings/model/hotkeySettings';
import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import {
  buildShortcutOverrideLabel,
  type CommandShortcutOverrides
} from '../../shared/commands/keymap';
import {
  formatShortcutSetDisplayEntries,
  formatShortcutSetSearchLabel
} from '../../shared/commands/shortcutDisplay';
import type { CommandPaletteItem } from '../../shared/commands/types';
import type { LocalizationContextValue } from '../../shared/localization/localizationContext';
import { resolveSystemEntryDisplayName } from '../../shared/localization/systemEntryNames';
import { IMMERSIVE_READING_SHORTCUT_COMMANDS } from '../components/immersiveReadingShortcuts';

import { mapPaletteItemsToHotkeyItems } from './reviewHotkeysState';

export interface AppHotkeySettings {
  hotkeyItems: HotkeySettingItem[];
  onHotkeyReset: (commandId: string) => void;
  onHotkeyResetAll: () => void;
  onHotkeyUpdate: (
    commandId: string,
    slot: 'primary' | 'secondary',
    nextLabel: string
  ) => HotkeyUpdateResult;
  shortcutMap: Record<string, import('../../shared/commands/types').CommandShortcutSet | undefined>;
  publicCommandItems?: CommandPaletteItem[];
  onRunPublicCommand?: (commandId: string) => void;
}

function buildImmersiveHotkeyItems(
  hotkeys: Pick<Parameters<typeof buildHotkeySettings>[1], 'overrides' | 'shortcutMap'>,
  t: LocalizationContextValue['t']
) {
  const section = t('desktop.immersiveShortcuts.section');
  return IMMERSIVE_READING_SHORTCUT_COMMANDS.map((command): HotkeySettingItem => {
    const shortcuts = hotkeys.shortcutMap[command.id];
    return {
      commandId: command.id,
      isCustomized: Boolean(hotkeys.overrides[command.id]),
      primaryShortcutLabel: shortcuts?.primary ? buildShortcutOverrideLabel(shortcuts.primary) : '',
      secondaryShortcutLabel: shortcuts?.secondary ? buildShortcutOverrideLabel(shortcuts.secondary) : '',
      section,
      shortcutDisplayEntries: formatShortcutSetDisplayEntries(shortcuts),
      shortcutSummaryLabel: formatShortcutSetSearchLabel(shortcuts),
      title: t(command.summaryKey)
    };
  });
}

export function buildHotkeySettings(
  paletteItems: CommandPaletteItem[],
  hotkeys: {
    overrides: CommandShortcutOverrides;
    shortcutMap: Record<
      string,
      import('../../shared/commands/types').CommandShortcutSet | undefined
    >;
    resetAllShortcuts: () => void;
    resetShortcut: (commandId: string) => void;
    updateShortcut: (
      commandId: string,
      slot: 'primary' | 'secondary',
      nextLabel: string
    ) => HotkeyUpdateResult;
  },
  { locale, t }: Pick<LocalizationContextValue, 'locale' | 't'>
): AppHotkeySettings {
  const globalCaptureShortcuts = hotkeys.shortcutMap[APP_COMMAND_IDS.globalCaptureToInbox];
  const globalCaptureItem: HotkeySettingItem = {
    commandId: APP_COMMAND_IDS.globalCaptureToInbox,
    isCustomized: Boolean(hotkeys.overrides[APP_COMMAND_IDS.globalCaptureToInbox]),
    primaryShortcutLabel: globalCaptureShortcuts?.primary
      ? buildShortcutOverrideLabel(globalCaptureShortcuts.primary)
      : '',
    secondaryShortcutLabel: globalCaptureShortcuts?.secondary
      ? buildShortcutOverrideLabel(globalCaptureShortcuts.secondary)
      : '',
    section: t('desktop.command.section.capture'),
    shortcutDisplayEntries: formatShortcutSetDisplayEntries(globalCaptureShortcuts),
    shortcutSummaryLabel: formatShortcutSetSearchLabel(globalCaptureShortcuts),
    title: t('desktop.command.globalCaptureToInbox', {
      inbox: resolveSystemEntryDisplayName(locale, 'inbox')
    })
  };
  return {
    hotkeyItems: [
      globalCaptureItem,
      ...mapPaletteItemsToHotkeyItems(paletteItems, hotkeys.overrides),
      ...buildImmersiveHotkeyItems(hotkeys, t)
    ],
    onHotkeyReset: hotkeys.resetShortcut,
    onHotkeyResetAll: hotkeys.resetAllShortcuts,
    onHotkeyUpdate: hotkeys.updateShortcut,
    shortcutMap: hotkeys.shortcutMap
  };
}

import type {
  HotkeySettingItem,
  HotkeyUpdateResult
} from '../../features/settings/model/hotkeySettings';
import { EDITOR_FORMATTING_COMMANDS } from '../../shared/commands/editorFormattingShortcuts';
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
import { FEED_SHORTCUT_COMMANDS } from '../components/feed/feedShortcutCommands';
import { IMMERSIVE_READING_SHORTCUT_COMMANDS } from '../components/immersiveReadingShortcuts';

import { markEditorFormattingShortcutConflicts } from './editorFormattingShortcutConflicts';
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

function buildModeHotkeyItem(
  commandId: string,
  title: string,
  section: string,
  hotkeys: Pick<Parameters<typeof buildHotkeySettings>[1], 'overrides' | 'shortcutMap'>
): HotkeySettingItem {
  const shortcuts = hotkeys.shortcutMap[commandId];
  return {
    commandId,
    isCustomized: Boolean(hotkeys.overrides[commandId]),
    primaryShortcutLabel: shortcuts?.primary ? buildShortcutOverrideLabel(shortcuts.primary) : '',
    secondaryShortcutLabel: shortcuts?.secondary ? buildShortcutOverrideLabel(shortcuts.secondary) : '',
    section,
    shortcutDisplayEntries: formatShortcutSetDisplayEntries(shortcuts),
    shortcutSummaryLabel: formatShortcutSetSearchLabel(shortcuts),
    title
  };
}

function buildImmersiveHotkeyItems(
  hotkeys: Pick<Parameters<typeof buildHotkeySettings>[1], 'overrides' | 'shortcutMap'>,
  t: LocalizationContextValue['t']
) {
  const section = t('desktop.immersiveShortcuts.section');
  return IMMERSIVE_READING_SHORTCUT_COMMANDS.map((command) =>
    buildModeHotkeyItem(command.id, t(command.summaryKey), section, hotkeys));
}

function buildFeedHotkeyItems(
  hotkeys: Pick<Parameters<typeof buildHotkeySettings>[1], 'overrides' | 'shortcutMap'>,
  t: LocalizationContextValue['t']
) {
  return FEED_SHORTCUT_COMMANDS.map((command) =>
    buildModeHotkeyItem(command.id, t(command.summaryKey), t('desktop.feed.shortcuts.section'), hotkeys));
}

function buildEditorFormattingHotkeyItems(
  hotkeys: Pick<Parameters<typeof buildHotkeySettings>[1], 'overrides' | 'shortcutMap'>,
  t: LocalizationContextValue['t']
) {
  return EDITOR_FORMATTING_COMMANDS.map((command) =>
    buildModeHotkeyItem(command.id, t(command.titleKey), t('desktop.command.section.editor'), hotkeys));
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
    hotkeyItems: markEditorFormattingShortcutConflicts([
      globalCaptureItem,
      ...mapPaletteItemsToHotkeyItems(paletteItems, hotkeys.overrides),
      ...buildEditorFormattingHotkeyItems(hotkeys, t),
      ...buildImmersiveHotkeyItems(hotkeys, t),
      ...buildFeedHotkeyItems(hotkeys, t)
    ], hotkeys.shortcutMap, t),
    onHotkeyReset: hotkeys.resetShortcut,
    onHotkeyResetAll: hotkeys.resetAllShortcuts,
    onHotkeyUpdate: hotkeys.updateShortcut,
    shortcutMap: hotkeys.shortcutMap
  };
}

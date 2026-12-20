import type { HotkeySettingItem } from '../../features/settings/model/hotkeySettings';
import { EDITOR_FORMATTING_COMMAND_IDS } from '../../shared/commands/editorFormattingShortcuts';
import { getShortcutSetShortcuts, getShortcutSignature } from '../../shared/commands/shortcuts';
import type { CommandShortcut, CommandShortcutSet } from '../../shared/commands/types';
import type { LocalizationContextValue } from '../../shared/localization/localizationContext';

type ShortcutMap = Record<string, CommandShortcutSet | undefined>;

const FORMATTING_IDS = new Set<string>(EDITOR_FORMATTING_COMMAND_IDS);
const FUNCTION_KEY_PATTERN = /^F(?:[1-9]|1[0-9]|2[0-4])$/;

function usesShortcut(shortcuts: CommandShortcutSet | undefined, candidate: CommandShortcut) {
  const signature = getShortcutSignature(candidate);
  return getShortcutSetShortcuts(shortcuts).some((shortcut) => getShortcutSignature(shortcut) === signature);
}

/** Why a shortcut cannot be taken, or null. Application commands run first, so a shared key would disable formatting. */
export function findEditorFormattingShortcutRejection({ candidate, commandId, shortcutMap }: {
  candidate: CommandShortcut;
  commandId: string;
  shortcutMap: ShortcutMap;
}) {
  const isFormatting = FORMATTING_IDS.has(commandId);
  const typesText = !candidate.altKey && !candidate.ctrlKey && !candidate.metaKey && !FUNCTION_KEY_PATTERN.test(candidate.key);
  if (isFormatting && typesText) {
    return 'Formatting shortcuts need Cmd, Ctrl, Option or Alt. Choose another shortcut.';
  }
  const taken = Object.entries(shortcutMap).some(([otherId, shortcuts]) =>
    otherId !== commandId && (isFormatting || FORMATTING_IDS.has(otherId)) && usesShortcut(shortcuts, candidate));
  return taken ? 'This shortcut is already used by another command. Choose another shortcut.' : null;
}

/** Flags keys already shared by a formatting command and another command, such as ones customized before. */
export function markEditorFormattingShortcutConflicts(
  items: HotkeySettingItem[],
  shortcutMap: ShortcutMap,
  t: LocalizationContextValue['t']
): HotkeySettingItem[] {
  return items.map((item) => {
    const shortcuts = getShortcutSetShortcuts(shortcutMap[item.commandId]);
    const other = items.find((candidate) =>
      candidate.commandId !== item.commandId &&
      (FORMATTING_IDS.has(item.commandId) || FORMATTING_IDS.has(candidate.commandId)) &&
      shortcuts.some((shortcut) => usesShortcut(shortcutMap[candidate.commandId], shortcut)));
    return other
      ? { ...item, conflictMessage: t('settings.hotkeys.sharedWith', { title: other.title }), conflictSeverity: 'warning' as const }
      : item;
  });
}

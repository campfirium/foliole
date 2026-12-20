import { useEffect } from 'react';

import { EDITOR_FORMATTING_COMMAND_IDS } from '../../shared/commands/editorFormattingShortcuts';
import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import { resolveCommandShortcutDispatch } from '../../shared/commands/shortcutDispatcher';
import { matchesShortcutSet } from '../../shared/commands/shortcuts';
import type { CommandPaletteItem, CommandShortcutSet } from '../../shared/commands/types';
import { onWindowKeydownCapture } from '../../shared/platform/keyboard';
import { usesMacShortcutProjection } from '../../shared/platform/runtime/operatingSystem';
import { FEED_SHORTCUT_COMMAND_IDS } from '../components/feed/feedShortcutCommands';
import { IMMERSIVE_READING_SHORTCUT_COMMAND_IDS } from '../components/immersiveReadingShortcuts';

import { isEditableElement, ownsTextHistory } from './commandTextHistory';
import { DOCUMENT_SHORTCUT_COMMAND_IDS, REVIEW_SHORTCUT_COMMAND_IDS } from './reviewHotkeysState';

const DEDICATED_SHORTCUT_COMMAND_IDS = new Set<string>([
  ...DOCUMENT_SHORTCUT_COMMAND_IDS,
  ...REVIEW_SHORTCUT_COMMAND_IDS,
  ...IMMERSIVE_READING_SHORTCUT_COMMAND_IDS,
  ...FEED_SHORTCUT_COMMAND_IDS,
  ...EDITOR_FORMATTING_COMMAND_IDS,
  APP_COMMAND_IDS.closeSettings,
  APP_COMMAND_IDS.openCommandPalette,
  APP_COMMAND_IDS.openWorkspaceSearch,
  APP_COMMAND_IDS.toggleImmersiveMode
]);

const FUNCTION_KEY_PATTERN = /^F(?:[1-9]|1[0-9]|2[0-4])$/;

function shouldSkipCommandShortcut(args: {
  event: KeyboardEvent;
  isCommandSurfaceOpen: boolean;
  shortcutMap: Record<string, CommandShortcutSet | undefined>;
}) {
  if (args.isCommandSurfaceOpen) {
    return true;
  }
  const isEditing = isEditableElement(args.event.target) || isEditableElement(document.activeElement);
  if (!isEditing) {
    return false;
  }
  const isHistoryShortcut =
    matchesShortcutSet(args.event, args.shortcutMap[APP_COMMAND_IDS.undo]) ||
    matchesShortcutSet(args.event, args.shortcutMap[APP_COMMAND_IDS.redo]);
  if (isHistoryShortcut && (ownsTextHistory(args.event.target) || ownsTextHistory(document.activeElement))) {
    return true;
  }
  const isContentHistoryShortcut =
    args.event.target instanceof Element &&
    Boolean(args.event.target.closest('[data-undo-history-owner="content"]')) &&
    (
      matchesShortcutSet(args.event, args.shortcutMap[APP_COMMAND_IDS.undo]) ||
      matchesShortcutSet(args.event, args.shortcutMap[APP_COMMAND_IDS.redo])
    );
  if (isContentHistoryShortcut) {
    return false;
  }
  return !args.event.altKey && !args.event.ctrlKey && !args.event.metaKey && !FUNCTION_KEY_PATTERN.test(args.event.key);
}

function isRepeatedEditShortcut(event: KeyboardEvent, shortcutMap: Record<string, CommandShortcutSet | undefined>) {
  if (!event.repeat || event.isComposing) return false;
  const isMac = usesMacShortcutProjection();
  const hasStandardModifier = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  const key = event.key.toLowerCase();
  const isStandardEditShortcut = hasStandardModifier && !event.altKey && (
    key === 'z' || (!event.shiftKey && (key === 'x' || (!isMac && key === 'y')))
  );
  return isStandardEditShortcut || matchesShortcutSet(event, shortcutMap[APP_COMMAND_IDS.undo]) ||
    matchesShortcutSet(event, shortcutMap[APP_COMMAND_IDS.redo]);
}

export function useAppCommandShortcutDispatcher(args: {
  isCommandSurfaceOpen: boolean;
  items: CommandPaletteItem[];
  runCommand: (id: string) => void;
  shortcutMap: Record<string, CommandShortcutSet | undefined>;
}) {
  useEffect(
    () =>
      onWindowKeydownCapture((event) => {
        // Consume the repeat before Chromium can run its default editing action.
        if (!args.isCommandSurfaceOpen && isRepeatedEditShortcut(event, args.shortcutMap)) {
          event.preventDefault();
          return;
        }

        if (shouldSkipCommandShortcut({
          event,
          isCommandSurfaceOpen: args.isCommandSurfaceOpen,
          shortcutMap: args.shortcutMap
        })) {
          return;
        }
        const commandId = resolveCommandShortcutDispatch({
          event,
          ignoredCommandIds: DEDICATED_SHORTCUT_COMMAND_IDS,
          items: args.items,
          shortcutMap: args.shortcutMap
        });
        if (!commandId) {
          return;
        }
        event.preventDefault();
        args.runCommand(commandId);
      }),
    [args]
  );
}

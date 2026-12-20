import { useCallback, useEffect, useMemo, useState } from 'react';

import type { HotkeySettingItem, HotkeyUpdateResult } from '../../features/settings/model/hotkeySettings';
import { findSystemGlobalShortcutConflict } from '../../shared/commands/conflicts';
import { getPlatformDefaultCommandShortcuts } from '../../shared/commands/defaultShortcuts';
import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import {
  buildShortcutOverrideLabel,
  getCommandShortcutOverrides,
  resolveCommandShortcutMap,
  setCommandShortcutOverrides,
  type CommandShortcutOverrides
} from '../../shared/commands/keymap';
import { formatShortcutSetDisplayEntries, formatShortcutSetSearchLabel } from '../../shared/commands/shortcutDisplay';
import { parseShortcutLabel } from '../../shared/commands/shortcuts';
import type { CommandPaletteItem, CommandShortcut, CommandShortcutSet } from '../../shared/commands/types';
import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { definedProps } from '../../shared/lib/definedProps';
import { IMMERSIVE_READING_SHORTCUT_COMMAND_IDS } from '../components/immersiveReadingShortcuts';

import { findEditorFormattingShortcutRejection } from './editorFormattingShortcutConflicts';
import { findFeedShortcutRejection } from './feedShortcutValidation';

export const REVIEW_SHORTCUT_COMMAND_IDS = [
  APP_COMMAND_IDS.revealReviewAnswer,
  APP_COMMAND_IDS.gradeReviewAgain,
  APP_COMMAND_IDS.gradeReviewHard,
  APP_COMMAND_IDS.gradeReviewGood,
  APP_COMMAND_IDS.gradeReviewEasy,
  APP_COMMAND_IDS.readingReviewSoon,
  APP_COMMAND_IDS.readingReviewLater,
  APP_COMMAND_IDS.readingReviewRead,
  APP_COMMAND_IDS.readingReviewDismiss,
  APP_COMMAND_IDS.reviewScrollReadingDown,
  APP_COMMAND_IDS.reviewScrollReadingUp,
  APP_COMMAND_IDS.deleteCurrentReviewItem,
  APP_COMMAND_IDS.reviewNavigateParent,
  APP_COMMAND_IDS.reviewNavigateBack,
  APP_COMMAND_IDS.reviewNavigateForward,
  APP_COMMAND_IDS.reviewNavigateDown,
  APP_COMMAND_IDS.reviewNavigatePreviousSibling,
  APP_COMMAND_IDS.reviewNavigateNextSibling,
  APP_COMMAND_IDS.deleteReviewSourceTopic
] as const;

const MODE_SHORTCUT_COMMAND_IDS = new Set<string>([...REVIEW_SHORTCUT_COMMAND_IDS, ...IMMERSIVE_READING_SHORTCUT_COMMAND_IDS]);

const IMMERSIVE_RESERVED_SHORTCUT_KEYS = new Set(['Enter', 'Escape', '?', '/']);

// Enter, ? and Esc are handled before the customizable immersive commands, so
// binding them would leave the command unreachable.
function isImmersiveReservedShortcut(commandId: string, shortcut: CommandShortcut) {
  if (!(IMMERSIVE_READING_SHORTCUT_COMMAND_IDS as readonly string[]).includes(commandId)) {
    return false;
  }
  if (shortcut.altKey || shortcut.ctrlKey || shortcut.metaKey) {
    return false;
  }
  return shortcut.key === '/' ? Boolean(shortcut.shiftKey) : IMMERSIVE_RESERVED_SHORTCUT_KEYS.has(shortcut.key);
}

function validateShortcutUpdate(args: {
  commandId: string;
  normalized: string;
  parsed: CommandShortcut | null;
  shortcutMap: Record<string, CommandShortcutSet | undefined>;
}): HotkeyUpdateResult | null {
  if (args.normalized && !args.parsed) {
    return { status: 'invalid', message: 'Shortcut is invalid.' };
  }
  if (!args.parsed) {
    return null;
  }
  if (isImmersiveReservedShortcut(args.commandId, args.parsed)) {
    return { status: 'blocked', message: 'Enter, ? and Esc are reserved in immersive reading. Choose another shortcut.' };
  }
  if (findSystemGlobalShortcutConflict({
    candidate: args.parsed,
    commandId: args.commandId,
    shortcutMap: args.shortcutMap,
    systemGlobalCommandId: APP_COMMAND_IDS.globalCaptureToInbox
  })) {
    return { status: 'blocked', message: 'This shortcut conflicts with the global Capture shortcut. Choose another shortcut.' };
  }
  const rejection = findEditorFormattingShortcutRejection({
    candidate: args.parsed,
    commandId: args.commandId,
    shortcutMap: args.shortcutMap
  }) ?? findFeedShortcutRejection({
    candidate: args.parsed,
    commandId: args.commandId,
    modeCommandIds: MODE_SHORTCUT_COMMAND_IDS,
    shortcutMap: args.shortcutMap
  });
  return rejection ? { status: 'blocked', message: rejection } : null;
}

export const DOCUMENT_SHORTCUT_COMMAND_IDS = [APP_COMMAND_IDS.enterPriorityMode] as const;

export const APP_SHORTCUT_COMMAND_IDS = Object.values(APP_COMMAND_IDS);

export function mapPaletteItemsToHotkeyItems(items: CommandPaletteItem[], overrides: CommandShortcutOverrides): HotkeySettingItem[] {
  return items.map((item) => {
    const shortcutDisplayEntries = formatShortcutSetDisplayEntries(item.shortcuts);
    return {
      commandId: item.id,
      title: item.title,
      primaryShortcutLabel: item.shortcuts?.primary ? buildShortcutOverrideLabel(item.shortcuts.primary) : '',
      secondaryShortcutLabel: item.shortcuts?.secondary ? buildShortcutOverrideLabel(item.shortcuts.secondary) : '',
      shortcutSummaryLabel: formatShortcutSetSearchLabel(item.shortcuts),
      shortcutDisplayEntries,
      isCustomized: Boolean(overrides[item.id]),
      ...definedProps({ section: item.section })
    };
  });
}

export function useCommandShortcutState(commandIds: readonly string[]) {
  const [overrides, setOverrides] = useState<CommandShortcutOverrides>(() => getCommandShortcutOverrides());
  const defaultShortcuts = useMemo(() => getPlatformDefaultCommandShortcuts(), []);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === APP_SETTINGS_STORAGE_KEYS.commandShortcutOverrides) {
        setOverrides(getCommandShortcutOverrides());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const shortcutMap = useMemo(
    () => resolveCommandShortcutMap({ commandIds: [...commandIds], defaults: defaultShortcuts, overrides }),
    [commandIds, defaultShortcuts, overrides]
  );

  const updateShortcut = useCallback((commandId: string, slot: 'primary' | 'secondary', nextLabel: string): HotkeyUpdateResult => {
    const normalized = nextLabel.trim();
    const parsed = normalized ? parseShortcutLabel(normalized) : null;
    const rejection = validateShortcutUpdate({ commandId, normalized, parsed, shortcutMap });
    if (rejection) {
      return rejection;
    }
    setOverrides((current) => {
      const next = { ...current };
      const entry = slot === 'primary'
        ? { ...current[commandId], primary: normalized }
        : { ...current[commandId], secondary: normalized };
      next[commandId] = entry;
      setCommandShortcutOverrides(next);
      return next;
    });
    return { status: 'applied', normalizedShortcutLabel: parsed ? buildShortcutOverrideLabel(parsed) : '' };
  }, [shortcutMap]);

  const resetShortcut = useCallback((commandId: string) => {
    setOverrides((current) => {
      const next = { ...current };
      delete next[commandId];
      setCommandShortcutOverrides(next);
      return next;
    });
  }, []);

  const resetAllShortcuts = useCallback(() => {
    setOverrides({});
    setCommandShortcutOverrides({});
  }, []);

  return { overrides, resetAllShortcuts, resetShortcut, shortcutMap, updateShortcut };
}

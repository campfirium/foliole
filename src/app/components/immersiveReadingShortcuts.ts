import { getPlatformDefaultCommandShortcuts } from '../../shared/commands/defaultShortcuts';
import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import { formatShortcutSetDisplayEntries } from '../../shared/commands/shortcutDisplay';
import { formatAriaKeyShortcuts } from '../../shared/commands/shortcuts';
import type { CommandShortcutSet } from '../../shared/commands/types';

type ImmersiveShortcutSummaryKey =
  | 'desktop.immersiveShortcuts.toggle'
  | 'desktop.immersiveShortcuts.nextParagraph'
  | 'desktop.immersiveShortcuts.previousParagraph'
  | 'desktop.immersiveShortcuts.highlightParagraph'
  | 'desktop.immersiveShortcuts.createNote'
  | 'desktop.immersiveShortcuts.toggleOutline'
  | 'desktop.immersiveShortcuts.toggleAide'
  | 'desktop.immersiveShortcuts.editTemporarily'
  | 'desktop.immersiveShortcuts.toggleList'
  | 'desktop.immersiveShortcuts.exit';

export interface ImmersiveReadingShortcut {
  ariaKeyShortcuts: string;
  key: string;
  summaryKey: ImmersiveShortcutSummaryKey;
}

export type ImmersiveShortcutMap = Record<string, CommandShortcutSet | undefined>;

// Customizable single-key reading commands. Enter, ? and Esc stay fixed so the
// mode can always be left and the list can always be reopened.
export const IMMERSIVE_READING_SHORTCUT_COMMANDS = [
  { id: APP_COMMAND_IDS.immersiveNextParagraph, summaryKey: 'desktop.immersiveShortcuts.nextParagraph' },
  { id: APP_COMMAND_IDS.immersivePreviousParagraph, summaryKey: 'desktop.immersiveShortcuts.previousParagraph' },
  { id: APP_COMMAND_IDS.immersiveHighlightParagraph, summaryKey: 'desktop.immersiveShortcuts.highlightParagraph' },
  { id: APP_COMMAND_IDS.immersiveCreateNote, summaryKey: 'desktop.immersiveShortcuts.createNote' },
  { id: APP_COMMAND_IDS.immersiveToggleOutline, summaryKey: 'desktop.immersiveShortcuts.toggleOutline' },
  { id: APP_COMMAND_IDS.immersiveToggleAide, summaryKey: 'desktop.immersiveShortcuts.toggleAide' }
] as const satisfies readonly { id: string; summaryKey: ImmersiveShortcutSummaryKey }[];

export const IMMERSIVE_READING_SHORTCUT_COMMAND_IDS = IMMERSIVE_READING_SHORTCUT_COMMANDS.map((command) => command.id);

export const IMMERSIVE_READING_RESERVED_KEYS = ['Enter', 'Escape', '?'] as const;

const FIXED_IMMERSIVE_READING_SHORTCUTS: ImmersiveReadingShortcut[] = [
  { ariaKeyShortcuts: 'Enter', key: 'Enter', summaryKey: 'desktop.immersiveShortcuts.editTemporarily' },
  { ariaKeyShortcuts: '?', key: '?', summaryKey: 'desktop.immersiveShortcuts.toggleList' },
  { ariaKeyShortcuts: 'Escape', key: 'Esc', summaryKey: 'desktop.immersiveShortcuts.exit' }
];

let defaultImmersiveShortcutMap: ImmersiveShortcutMap | null = null;

export function getDefaultImmersiveShortcutMap(): ImmersiveShortcutMap {
  defaultImmersiveShortcutMap ??= getPlatformDefaultCommandShortcuts({ includeBrowserReservedShortcuts: true });
  return defaultImmersiveShortcutMap;
}

// A host map may predate these commands; a cleared shortcut stays an own key
// with an undefined value and must not fall back to the default.
export function resolveImmersiveShortcutSet(shortcutMap: ImmersiveShortcutMap, commandId: string) {
  return Object.hasOwn(shortcutMap, commandId) ? shortcutMap[commandId] : getDefaultImmersiveShortcutMap()[commandId];
}

function toDisplayEntries(shortcuts: CommandShortcutSet | undefined, summaryKey: ImmersiveShortcutSummaryKey) {
  return formatShortcutSetDisplayEntries(shortcuts).flatMap((entry) => {
    const shortcut = shortcuts?.[entry.slot];
    return shortcut ? [{
      ariaKeyShortcuts: formatAriaKeyShortcuts({ primary: shortcut }) ?? '',
      key: entry.label,
      summaryKey
    }] : [];
  });
}

export function getImmersiveReadingShortcuts(shortcutMap: ImmersiveShortcutMap) {
  return [
    ...toDisplayEntries(shortcutMap[APP_COMMAND_IDS.toggleImmersiveMode], 'desktop.immersiveShortcuts.toggle'),
    ...IMMERSIVE_READING_SHORTCUT_COMMANDS.flatMap((command) => toDisplayEntries(resolveImmersiveShortcutSet(shortcutMap, command.id), command.summaryKey)),
    ...FIXED_IMMERSIVE_READING_SHORTCUTS
  ];
}

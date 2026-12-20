import { getPlatformDefaultCommandShortcuts } from './defaultShortcuts';
import { APP_COMMAND_IDS } from './ids';
import { matchesShortcutSet } from './shortcuts';
import type { CommandShortcutSet } from './types';

export type EditorShortcutMap = Record<string, CommandShortcutSet | undefined>;

/** Customizable formatting commands that only run while a text editor has focus. */
export const EDITOR_FORMATTING_COMMANDS = [
  { id: APP_COMMAND_IDS.toggleBold, titleKey: 'desktop.command.toggleBold' },
  { id: APP_COMMAND_IDS.toggleItalic, titleKey: 'desktop.command.toggleItalic' }
] as const;

export type EditorFormattingCommandId = (typeof EDITOR_FORMATTING_COMMANDS)[number]['id'];

export const EDITOR_FORMATTING_COMMAND_IDS = EDITOR_FORMATTING_COMMANDS.map((command) => command.id);

let defaultShortcutMap: EditorShortcutMap | null = null;

// A cleared shortcut stays an own key with an undefined value and must not fall back to the default.
function resolveShortcutSet(shortcutMap: EditorShortcutMap, commandId: string) {
  if (Object.hasOwn(shortcutMap, commandId)) return shortcutMap[commandId];
  defaultShortcutMap ??= getPlatformDefaultCommandShortcuts({ includeBrowserReservedShortcuts: true });
  return defaultShortcutMap[commandId];
}

/** Non-Latin layouts report their own letter in `key`, so match the physical key instead. */
function withLatinKey(event: KeyboardEvent): KeyboardEvent {
  const letter = /^Key([A-Z])$/.exec(event.code)?.[1];
  if (!letter || event.key.length !== 1 || event.key.charCodeAt(0) < 128) return event;
  const { altKey, code, ctrlKey, metaKey, shiftKey } = event;
  return { altKey, code, ctrlKey, key: letter.toLowerCase(), metaKey, shiftKey } as KeyboardEvent;
}

export function findEditorFormattingCommand(event: KeyboardEvent, shortcutMap: EditorShortcutMap): EditorFormattingCommandId | null {
  const latinEvent = withLatinKey(event);
  return EDITOR_FORMATTING_COMMAND_IDS.find((id) => matchesShortcutSet(latinEvent, resolveShortcutSet(shortcutMap, id))) ?? null;
}

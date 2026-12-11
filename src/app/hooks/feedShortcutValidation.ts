import { getShortcutSetShortcuts, getShortcutSignature } from '../../shared/commands/shortcuts';
import type { CommandShortcut, CommandShortcutSet } from '../../shared/commands/types';
import { FEED_SHORTCUT_COMMAND_IDS } from '../components/feed/feedShortcutCommands';

const FEED_IDS = new Set<string>(FEED_SHORTCUT_COMMAND_IDS);

// ? and Esc are handled before the customizable Feed commands.
function isFeedReservedShortcut(shortcut: CommandShortcut) {
  if (shortcut.altKey || shortcut.ctrlKey || shortcut.metaKey) return false;
  return shortcut.key === 'Escape' || shortcut.key === '?' || (shortcut.key === '/' && Boolean(shortcut.shiftKey));
}

/**
 * Why a shortcut cannot be taken, or null. Feed commands may not share keys with each other or
 * with application-wide commands. `modeCommandIds` only run inside Immersive Reading or review,
 * which never run together with Feed, so they may share keys with it.
 */
export function findFeedShortcutRejection({ candidate, commandId, modeCommandIds, shortcutMap }: {
  candidate: CommandShortcut;
  commandId: string;
  modeCommandIds: ReadonlySet<string>;
  shortcutMap: Record<string, CommandShortcutSet | undefined>;
}) {
  const isFeed = FEED_IDS.has(commandId);
  if (isFeed && isFeedReservedShortcut(candidate)) {
    return '? and Esc are reserved in Feed. Choose another shortcut.';
  }
  if (!isFeed && modeCommandIds.has(commandId)) return null;
  const signature = getShortcutSignature(candidate);
  const taken = Object.entries(shortcutMap).some(([otherId, shortcuts]) =>
    otherId !== commandId &&
    (isFeed ? !modeCommandIds.has(otherId) : FEED_IDS.has(otherId)) &&
    getShortcutSetShortcuts(shortcuts).some((shortcut) => getShortcutSignature(shortcut) === signature));
  return taken ? 'This shortcut is already used by another command. Choose another shortcut.' : null;
}

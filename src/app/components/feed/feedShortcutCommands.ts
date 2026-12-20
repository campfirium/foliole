import { APP_COMMAND_IDS } from '../../../shared/commands/ids';
import { formatShortcutSetDisplayEntries } from '../../../shared/commands/shortcutDisplay';
import { formatAriaKeyShortcuts } from '../../../shared/commands/shortcuts';
import { resolveImmersiveShortcutSet, type ImmersiveShortcutMap } from '../immersiveReadingShortcuts';

/** Customizable single-key commands of the Feed view. ? and Esc stay fixed. */
export const FEED_SHORTCUT_COMMANDS = [
  { action: 'next', id: APP_COMMAND_IDS.feedNextPost, summaryKey: 'desktop.feed.shortcuts.nextPost' },
  { action: 'previous', id: APP_COMMAND_IDS.feedPreviousPost, summaryKey: 'desktop.feed.shortcuts.previousPost' },
  { action: 'nextSource', id: APP_COMMAND_IDS.feedNextSource, summaryKey: 'desktop.feed.shortcuts.nextSource' },
  { action: 'previousSource', id: APP_COMMAND_IDS.feedPreviousSource, summaryKey: 'desktop.feed.shortcuts.previousSource' },
  { action: 'allPosts', id: APP_COMMAND_IDS.feedAllPosts, summaryKey: 'desktop.feed.allFeeds' },
  { action: 'pageDown', id: APP_COMMAND_IDS.feedPageDown, summaryKey: 'desktop.feed.shortcuts.pageDown' },
  { action: 'pageUp', id: APP_COMMAND_IDS.feedPageUp, summaryKey: 'desktop.feed.shortcuts.pageUp' },
  { action: 'toggleRead', id: APP_COMMAND_IDS.feedToggleRead, summaryKey: 'desktop.feed.shortcuts.toggleRead' },
  { action: 'save', id: APP_COMMAND_IDS.feedSave, summaryKey: 'desktop.feed.save' },
  { action: 'openOriginal', id: APP_COMMAND_IDS.feedOpenOriginal, summaryKey: 'desktop.feed.openOriginal' },
  { action: 'markAllRead', id: APP_COMMAND_IDS.feedMarkAllRead, summaryKey: 'desktop.feed.markListRead' },
  { action: 'markBelowRead', id: APP_COMMAND_IDS.feedMarkBelowRead, summaryKey: 'desktop.feed.shortcuts.markBelowRead' },
  { action: 'fetchFullText', id: APP_COMMAND_IDS.feedFetchFullText, summaryKey: 'desktop.feed.fullText.fetch' },
  { action: 'toggleUnreadOnly', id: APP_COMMAND_IDS.feedToggleUnreadOnly, summaryKey: 'desktop.feed.shortcuts.toggleUnreadOnly' },
  { action: 'refresh', id: APP_COMMAND_IDS.feedRefresh, summaryKey: 'desktop.feed.refresh' },
  { action: 'focusSearch', id: APP_COMMAND_IDS.feedSearch, summaryKey: 'desktop.feed.search' }
] as const;

export const FEED_SHORTCUT_COMMAND_IDS = FEED_SHORTCUT_COMMANDS.map((command) => command.id);

export type FeedShortcutMap = ImmersiveShortcutMap;

/** The keys of one Feed command: the user's, else the default; a cleared shortcut stays empty. */
export const resolveFeedShortcutSet = resolveImmersiveShortcutSet;

/** One row per command for the ? list, with the fixed keys last. */
export function getFeedShortcutRows(shortcutMap: FeedShortcutMap) {
  const rows = FEED_SHORTCUT_COMMANDS.map((command) => {
    const shortcuts = resolveFeedShortcutSet(shortcutMap, command.id);
    return {
      ariaKeyShortcuts: formatAriaKeyShortcuts(shortcuts) ?? '',
      keys: formatShortcutSetDisplayEntries(shortcuts).map((entry) => entry.label),
      summaryKey: command.summaryKey
    };
  }).filter((row) => row.keys.length > 0);
  return [
    ...rows,
    { ariaKeyShortcuts: '?', keys: ['?'], summaryKey: 'desktop.feed.shortcuts.toggleList' as const },
    { ariaKeyShortcuts: 'Escape', keys: ['Esc'], summaryKey: 'desktop.feed.shortcuts.dismiss' as const }
  ];
}

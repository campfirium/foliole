import { matchesShortcutSet } from '../../../shared/commands/shortcuts';

import { FEED_SHORTCUT_COMMANDS, resolveFeedShortcutSet, type FeedShortcutMap } from './feedShortcutCommands';

export interface FeedViewShortcutActions {
  allPosts: () => void;
  /** Closes the shortcut list or the search; false when neither is open. */
  dismiss: () => boolean;
  focusSearch: () => void;
  fetchFullText: () => void;
  markAllRead: () => void;
  markBelowRead: () => void;
  next: () => void;
  nextSource: () => void;
  openOriginal: () => void;
  /** Page keys report false when there is nothing to page, so the key keeps its usual effect. */
  pageDown: (repeat: boolean) => boolean;
  pageUp: () => boolean;
  previous: () => void;
  previousSource: () => void;
  refresh: () => void;
  save: () => void;
  toggleRead: () => void;
  toggleShortcuts: () => void;
  toggleUnreadOnly: () => void;
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
}

function isInsideDialog(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest('[role="dialog"], [role="menu"]'));
}

/** Whether a selection toolbar is open, or text of the open post is selected: the keys then belong to annotating. */
function isAnnotating() {
  if (document.querySelector('[data-annotation-toolbar="true"]')) return true;
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return false;
  const anchor = selection.anchorNode instanceof Element ? selection.anchorNode : selection.anchorNode?.parentElement;
  return Boolean(anchor?.closest('[data-feed-article]'));
}

function resolveFeedKeyAction(
  event: KeyboardEvent,
  actions: FeedViewShortcutActions,
  shortcutMap: FeedShortcutMap
): ((repeat: boolean) => boolean | void) | null {
  const plain = !event.altKey && !event.ctrlKey && !event.metaKey;
  if (plain && event.key === '?') return actions.toggleShortcuts;
  if (plain && event.key === 'Escape') return actions.dismiss;
  const command = FEED_SHORTCUT_COMMANDS.find((candidate) =>
    matchesShortcutSet(event, resolveFeedShortcutSet(shortcutMap, candidate.id)));
  return command ? actions[command.action] : null;
}

/**
 * Single-key shortcuts of the Feed view, read from the user's shortcut settings; ? lists them and
 * Esc closes the list or the search. They step aside in text fields, dialogs and menus, and while
 * a selection toolbar is open or post text is selected, so annotating is not interrupted.
 * Returns whether the key was handled.
 */
export function handleFeedViewShortcut(event: KeyboardEvent, actions: FeedViewShortcutActions, shortcutMap: FeedShortcutMap) {
  if (event.defaultPrevented || event.isComposing) return false;
  if (isTypingTarget(event.target) || isInsideDialog(event.target) || isAnnotating()) return false;
  const action = resolveFeedKeyAction(event, actions, shortcutMap);
  if (!action || action(event.repeat) === false) return false;
  event.preventDefault();
  event.stopPropagation();
  return true;
}

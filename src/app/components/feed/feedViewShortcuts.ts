export interface FeedViewShortcutActions {
  focusSearch: () => void;
  ignore: () => void;
  markAllRead: () => void;
  next: () => void;
  openOriginal: () => void;
  previous: () => void;
  save: () => void;
  toggleRead: () => void;
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
}

function isInsideDialog(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest('[role="dialog"], [role="menu"]'));
}

/**
 * Single-key shortcuts of the Feed view: J/K or ↓/↑ move between posts, M toggles read,
 * I ignores, S saves, O opens the original, Shift+M marks all read and / searches.
 * Returns whether the key was handled.
 */
export function handleFeedViewShortcut(event: KeyboardEvent, actions: FeedViewShortcutActions) {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return false;
  if (isTypingTarget(event.target) || isInsideDialog(event.target)) return false;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const action = event.shiftKey
    ? (key === 'm' ? actions.markAllRead : null)
    : ({
        '/': actions.focusSearch,
        ArrowDown: actions.next,
        ArrowUp: actions.previous,
        i: actions.ignore,
        j: actions.next,
        k: actions.previous,
        m: actions.toggleRead,
        o: actions.openOriginal,
        s: actions.save
      } as Record<string, (() => void) | undefined>)[key] ?? null;
  if (!action) return false;
  event.preventDefault();
  event.stopPropagation();
  action();
  return true;
}

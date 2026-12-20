import { describe, expect, it, vi } from 'vitest';

import { getPlatformDefaultCommandShortcuts } from '../../../shared/commands/defaultShortcuts';
import { APP_COMMAND_IDS } from '../../../shared/commands/ids';

import { handleFeedViewShortcut, type FeedViewShortcutActions } from './feedViewShortcuts';

function createActions(): FeedViewShortcutActions {
  return {
    allPosts: vi.fn(), nextSource: vi.fn(), previousSource: vi.fn(),
    dismiss: vi.fn(() => false), fetchFullText: vi.fn(), focusSearch: vi.fn(), markAllRead: vi.fn(), markBelowRead: vi.fn(), next: vi.fn(),
    pageDown: vi.fn(() => true), pageUp: vi.fn(() => true), refresh: vi.fn(), toggleUnreadOnly: vi.fn(),
    openOriginal: vi.fn(), previous: vi.fn(), save: vi.fn(), toggleRead: vi.fn(), toggleShortcuts: vi.fn()
  };
}

const DEFAULTS = getPlatformDefaultCommandShortcuts({ includeBrowserReservedShortcuts: true });
const handle = (event: KeyboardEvent, actions: FeedViewShortcutActions, map = DEFAULTS as Record<string, never>) =>
  handleFeedViewShortcut(event, actions, map);

function press(init: KeyboardEventInit, target: EventTarget = document.body) {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(event, 'target', { value: target });
  return event;
}

describe('handleFeedViewShortcut', () => {
  it.each([
    ['j', 'next'], ['ArrowDown', 'next'], ['k', 'previous'], ['ArrowUp', 'previous'],
    ['m', 'toggleRead'], ['s', 'save'], ['b', 'openOriginal'], ['v', 'openOriginal'], ['a', 'allPosts'], ['/', 'focusSearch'], ['w', 'fetchFullText'], ['u', 'toggleUnreadOnly'],
    ['r', 'refresh'], [' ', 'pageDown']
  ] as const)('maps %s to %s', (key, action) => {
    const actions = createActions();
    const event = press({ key });
    expect(handle(event, actions)).toBe(true);
    expect(actions[action]).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  it('marks the list read with Shift+A and the posts below with Shift+M', () => {
    const actions = createActions();
    expect(handle(press({ key: 'M', shiftKey: true }), actions)).toBe(true);
    expect(actions.markBelowRead).toHaveBeenCalledOnce();
    expect(actions.markAllRead).not.toHaveBeenCalled();
    expect(handle(press({ key: 'A', shiftKey: true }), actions)).toBe(true);
    expect(actions.markAllRead).toHaveBeenCalledOnce();
    expect(actions.toggleRead).not.toHaveBeenCalled();
  });

  it('leaves typing, dialogs and modified keys alone', () => {
    const actions = createActions();
    const input = document.createElement('input');
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const inDialog = document.createElement('button');
    dialog.append(inDialog);
    expect(handle(press({ key: 'j' }, input), actions)).toBe(false);
    expect(handle(press({ key: 'j' }, inDialog), actions)).toBe(false);
    expect(handle(press({ key: 's', metaKey: true }), actions)).toBe(false);
    expect(handle(press({ key: 'i' }), actions)).toBe(false);
    expect(actions.next).not.toHaveBeenCalled();
    expect(actions.save).not.toHaveBeenCalled();
  });

  it('steps aside while a selection toolbar is open or post text is selected', () => {
    const actions = createActions();
    const toolbar = document.createElement('div');
    toolbar.dataset.annotationToolbar = 'true';
    document.body.append(toolbar);
    expect(handle(press({ key: 's' }), actions)).toBe(false);
    toolbar.remove();

    const article = document.createElement('article');
    article.dataset.feedArticle = 'post-1';
    article.textContent = 'Paper boats drift';
    document.body.append(article);
    const range = document.createRange();
    range.selectNodeContents(article);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    expect(handle(press({ key: 'j' }), actions)).toBe(false);
    window.getSelection()?.removeAllRanges();
    article.remove();
    expect(handle(press({ key: 'j' }), actions)).toBe(true);
    expect(actions.save).not.toHaveBeenCalled();
    expect(actions.next).toHaveBeenCalledOnce();
  });

});

describe('Feed keys that change the list', () => {
  it.each([['J', 'nextSource'], ['K', 'previousSource'], ['A', 'markAllRead']] as const)('maps Shift+%s to %s only', (key, action) => {
    const actions = createActions();
    expect(handle(press({ key, shiftKey: true }), actions)).toBe(true);
    expect(actions[action]).toHaveBeenCalledOnce();
    expect(actions.next).not.toHaveBeenCalled();
    expect(actions.previous).not.toHaveBeenCalled();
    expect(actions.allPosts).not.toHaveBeenCalled();
  });

  it('leaves G alone, so G then A also goes to all posts', () => {
    const actions = createActions();
    expect(handle(press({ key: 'g' }), actions)).toBe(false);
    expect(handle(press({ key: 'a' }), actions)).toBe(true);
    expect(actions.allPosts).toHaveBeenCalledOnce();
  });
});

describe('Feed shortcut settings and fixed keys', () => {
  it('follows the user shortcut settings, including a cleared one', () => {
    const actions = createActions();
    const map = { ...DEFAULTS, [APP_COMMAND_IDS.feedSave]: { primary: { key: 'l' } }, [APP_COMMAND_IDS.feedToggleRead]: undefined };
    expect(handleFeedViewShortcut(press({ key: 'l' }), actions, map)).toBe(true);
    expect(handleFeedViewShortcut(press({ key: 's' }), actions, map)).toBe(false);
    expect(handleFeedViewShortcut(press({ key: 'm' }), actions, map)).toBe(false);
    expect(actions.save).toHaveBeenCalledOnce();
    expect(actions.toggleRead).not.toHaveBeenCalled();
  });

  it('toggles the list with ? and takes Esc only when something is open', () => {
    const actions = createActions();
    expect(handle(press({ key: '?', shiftKey: true }), actions)).toBe(true);
    expect(actions.toggleShortcuts).toHaveBeenCalledOnce();
    expect(handle(press({ key: 'Escape' }), actions)).toBe(false);
    vi.mocked(actions.dismiss).mockReturnValue(true);
    expect(handle(press({ key: 'Escape' }), actions)).toBe(true);
  });

  it('pages back with Shift+Space and leaves the key alone when there is nothing to page', () => {
    const actions = createActions();
    expect(handle(press({ key: ' ', shiftKey: true }), actions)).toBe(true);
    expect(actions.pageUp).toHaveBeenCalledOnce();
    vi.mocked(actions.pageDown).mockReturnValue(false);
    const event = press({ key: ' ', repeat: true });
    expect(handle(event, actions)).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(actions.pageDown).toHaveBeenCalledWith(true);
  });
});

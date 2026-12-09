import { describe, expect, it, vi } from 'vitest';

import { handleFeedViewShortcut, type FeedViewShortcutActions } from './feedViewShortcuts';

function createActions(): FeedViewShortcutActions {
  return {
    focusSearch: vi.fn(), ignore: vi.fn(), markAllRead: vi.fn(), next: vi.fn(),
    openOriginal: vi.fn(), previous: vi.fn(), save: vi.fn(), toggleRead: vi.fn()
  };
}

function press(init: KeyboardEventInit, target: EventTarget = document.body) {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(event, 'target', { value: target });
  return event;
}

describe('handleFeedViewShortcut', () => {
  it.each([
    ['j', 'next'], ['ArrowDown', 'next'], ['k', 'previous'], ['ArrowUp', 'previous'],
    ['m', 'toggleRead'], ['i', 'ignore'], ['s', 'save'], ['o', 'openOriginal'], ['/', 'focusSearch']
  ] as const)('maps %s to %s', (key, action) => {
    const actions = createActions();
    const event = press({ key });
    expect(handleFeedViewShortcut(event, actions)).toBe(true);
    expect(actions[action]).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  it('marks all read only with Shift+M', () => {
    const actions = createActions();
    expect(handleFeedViewShortcut(press({ key: 'M', shiftKey: true }), actions)).toBe(true);
    expect(actions.markAllRead).toHaveBeenCalledOnce();
    expect(actions.toggleRead).not.toHaveBeenCalled();
    expect(handleFeedViewShortcut(press({ key: 'J', shiftKey: true }), actions)).toBe(false);
  });

  it('leaves typing, dialogs and modified keys alone', () => {
    const actions = createActions();
    const input = document.createElement('input');
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const inDialog = document.createElement('button');
    dialog.append(inDialog);
    expect(handleFeedViewShortcut(press({ key: 'j' }, input), actions)).toBe(false);
    expect(handleFeedViewShortcut(press({ key: 'j' }, inDialog), actions)).toBe(false);
    expect(handleFeedViewShortcut(press({ key: 's', metaKey: true }), actions)).toBe(false);
    expect(handleFeedViewShortcut(press({ key: 'x' }), actions)).toBe(false);
    expect(actions.next).not.toHaveBeenCalled();
    expect(actions.save).not.toHaveBeenCalled();
  });

  it('steps aside while a selection toolbar is open or post text is selected', () => {
    const actions = createActions();
    const toolbar = document.createElement('div');
    toolbar.dataset.annotationToolbar = 'true';
    document.body.append(toolbar);
    expect(handleFeedViewShortcut(press({ key: 's' }), actions)).toBe(false);
    toolbar.remove();

    const article = document.createElement('article');
    article.dataset.feedArticle = 'post-1';
    article.textContent = 'Paper boats drift';
    document.body.append(article);
    const range = document.createRange();
    range.selectNodeContents(article);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    expect(handleFeedViewShortcut(press({ key: 'j' }), actions)).toBe(false);
    window.getSelection()?.removeAllRanges();
    article.remove();
    expect(handleFeedViewShortcut(press({ key: 'j' }), actions)).toBe(true);
    expect(actions.save).not.toHaveBeenCalled();
    expect(actions.next).toHaveBeenCalledOnce();
  });
});

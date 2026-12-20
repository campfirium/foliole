import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { open, press, shown, type, view } from './markCaret.testSupport';

const ANDROID = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36';

function touch(kind: string, points: { x: number; y: number }[]) {
  const event = new Event(kind, { bubbles: true });
  Object.assign(event, {
    targetTouches: points.map(({ x, y }) => ({ clientX: x, clientY: y })),
    touches: points.map(({ x, y }) => ({ clientX: x, clientY: y }))
  });
  view!.contentDOM.dispatchEvent(event);
}

function tap(moveBy = 0) {
  touch('touchstart', [{ x: 10, y: 10 }]);
  if (moveBy) touch('touchmove', [{ x: 10, y: 10 + moveBy }]);
  touch('touchend', []);
  vi.advanceTimersByTime(400);
  return shown();
}

function compose(from: number, to: number, insert: string) {
  view!.dispatch({ changes: { from, insert, to }, selection: { anchor: from + insert.length }, userEvent: 'input.type.compose' });
  return shown();
}

function select(position: number, userEvent = 'select') {
  view!.dispatch({ selection: { anchor: position }, userEvent });
  return shown();
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('tapping the caret again at a style boundary', () => {
  it.each([
    ['**bold**| after', '**bold|** after'],
    ['before |**bold**', 'before **|bold**'],
    ['==mark==| after', '==mark|== after'],
    ['***both***| after', '***both|*** after']
  ])('switches sides in %s and back', (outside, inside) => {
    open(outside);
    view!.focus();
    expect(tap()).toBe(inside);
    expect(tap()).toBe(outside);
  });

  it('switches sides when the system reports the same tap as a selection', () => {
    open('**bold|** after');
    view!.focus();
    touch('touchstart', [{ x: 10, y: 10 }]);
    touch('touchend', []);
    select(6, 'select.pointer');
    vi.advanceTimersByTime(400);
    expect(shown()).toBe('**bold**| after');
  });

  it('leaves scrolling, double taps, a first tap and plain text alone', () => {
    open('**bold**| after');
    expect(tap()).toBe('**bold**| after');
    view!.focus();
    expect(tap(40)).toBe('**bold**| after');
    touch('touchstart', [{ x: 10, y: 10 }]);
    touch('touchend', []);
    view!.dispatch({ selection: { anchor: 2, head: 6 }, userEvent: 'select.pointer' });
    vi.advanceTimersByTime(400);
    expect(shown()).toBe('**|bold|** after');
    select(11);
    expect(tap()).toBe('**bold** af|ter');
  });

  it('does not switch when text was typed right after the tap', () => {
    open('**bold**| after');
    view!.focus();
    touch('touchstart', [{ x: 10, y: 10 }]);
    touch('touchend', []);
    type('x');
    vi.advanceTimersByTime(400);
    expect(shown()).toBe('**bold**x| after');
  });
});

describe('soft keyboards', () => {
  it('crosses a hidden edge when the keyboard moves the caret one character at a time', () => {
    open('**bold**| after');
    expect(select(7)).toBe('**bold|** after');
    expect(select(7)).toBe('**bold**| after');
  });

  it('deletes visible text with one Backspace while an Android keyboard is composing', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ANDROID);
    open('**bold**| after');
    vi.spyOn(view!, 'composing', 'get').mockReturnValue(true);
    expect(press('Backspace')).toBe('**bol|** after');
  });
});

describe('soft keyboard text after a space at the end of a style', () => {
  it('keeps continuing the style when composed text is corrected', () => {
    open('*word|*');
    expect(type(' ')).toBe('*word* |');
    compose(7, 7, 'nexr');
    view!.dispatch({ changes: { from: 10, to: 11 }, userEvent: 'delete.backward' });
    expect(compose(7, 10, 'next')).toBe('*word* next|');
    view!.contentDOM.dispatchEvent(new Event('compositionend', { bubbles: true }));
    vi.advanceTimersByTime(100);
    expect(shown()).toBe('*word next|*');
  });

  it('follows compositions that Android reports outside the content element once editing starts', () => {
    open('*word|*');
    const editContext = new EventTarget();
    Object.assign(view!.contentDOM, { editContext });
    type(' ');
    editContext.dispatchEvent(new Event('compositionstart'));
    compose(7, 7, 'n');
    type('o');
    vi.advanceTimersByTime(400);
    expect(shown()).toBe('*word* no|');
    editContext.dispatchEvent(new Event('compositionend'));
    vi.advanceTimersByTime(100);
    expect(shown()).toBe('*word no|*');
  });

  it('does not move text of a composition that the editor already takes for finished', () => {
    open('*word|*');
    type(' ');
    view!.contentDOM.dispatchEvent(new Event('compositionstart', { bubbles: true }));
    compose(7, 7, 'ne');
    view!.dispatch({ changes: { from: 8, to: 9 }, userEvent: 'delete.backward' });
    expect(type('o')).toBe('*word* no|');
    vi.advanceTimersByTime(400);
    expect(shown()).toBe('*word* no|');
    view!.contentDOM.dispatchEvent(new Event('compositionend', { bubbles: true }));
    vi.advanceTimersByTime(100);
    expect(shown()).toBe('*word no|*');
  });

  it('keeps the style when two spaces become a period', () => {
    open('*word|*');
    type(' ');
    view!.dispatch({ changes: { from: 6, insert: '. ', to: 7 }, selection: { anchor: 8 }, userEvent: 'input.type' });
    expect(shown()).toBe('*word.* |');
    expect(type('N')).toBe('*word. N|*');
  });

  it('closes the style before a line break that arrives before composed text joined', () => {
    open('*word|*');
    type(' ');
    compose(7, 7, 'next');
    view!.dispatch({ changes: { from: 11, insert: '\n' }, selection: { anchor: 12 }, userEvent: 'input' });
    expect(shown()).toBe('*word next*\n|');
  });
});

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';

import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';

import { FloatingWindow } from './FloatingWindow';
import { useFloatingWindow } from './useFloatingWindow';

const sizeKey = APP_SETTINGS_STORAGE_KEYS.linkPanelSize;

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
}

function Scene() {
  const { rect, startMove, startResize } = useFloatingWindow({ sizeKey: 'linkPanelSize' });
  return (
    <FloatingWindow label="page" onResizeStart={startResize} rect={rect} role="dialog">
      <header data-testid="header" onPointerDown={startMove}><button>close</button></header>
    </FloatingWindow>
  );
}

function frame() {
  const { height, left, top, width } = screen.getByRole('dialog').parentElement!.style;
  return [left, top, width, height].map((value) => parseInt(value, 10));
}

function edge(name: string) {
  return document.querySelector(`[data-resize-edge="${name}"]`)!;
}

const down = { button: 0, buttons: 1, clientX: 500, clientY: 500, isPrimary: true, pointerId: 1 };

beforeEach(() => {
  Object.assign(HTMLElement.prototype, { hasPointerCapture: () => false, releasePointerCapture: () => undefined, setPointerCapture: () => undefined });
  window.localStorage.clear();
  setViewport(1600, 1000);
});

afterAll(() => {
  for (const name of ['hasPointerCapture', 'releasePointerCapture', 'setPointerCapture']) Reflect.deleteProperty(HTMLElement.prototype, name);
});

it('resizes from the left side and saves the size once, on release', () => {
  render(<Scene />);
  expect(frame()).toEqual([784, 16, 800, 800]);
  const save = vi.spyOn(Storage.prototype, 'setItem');

  fireEvent.pointerDown(edge('w'), down);
  expect(document.body).toHaveClass('floating-window-active');
  fireEvent.pointerMove(edge('w'), { ...down, clientX: 600 });
  fireEvent.pointerMove(edge('w'), { ...down, clientX: 800 });
  expect(frame()).toEqual([1084, 16, 500, 800]);
  expect(save).not.toHaveBeenCalled();

  fireEvent.pointerUp(edge('w'), { ...down, buttons: 0, clientX: 800 });
  expect(document.body).not.toHaveClass('floating-window-active');
  expect(save).toHaveBeenCalledTimes(1);
  expect(JSON.parse(window.localStorage.getItem(sizeKey)!)).toEqual({ height: 800, width: 500 });
  save.mockRestore();
});

it('moves by the header but not by its buttons', () => {
  render(<Scene />);
  fireEvent.pointerDown(screen.getByRole('button'), down);
  fireEvent.pointerMove(screen.getByTestId('header'), { ...down, clientX: 300 });
  expect(frame()).toEqual([784, 16, 800, 800]);

  fireEvent.pointerDown(screen.getByTestId('header'), down);
  fireEvent.pointerMove(screen.getByTestId('header'), { ...down, clientX: 300, clientY: 550 });
  expect(frame()).toEqual([584, 66, 800, 800]);
});

it('stops following the pointer once the button is up, even when the release was missed', () => {
  render(<Scene />);
  const header = screen.getByTestId('header');
  fireEvent.pointerDown(header, down);
  fireEvent.pointerMove(header, { ...down, buttons: 0, clientX: 300 });
  fireEvent.pointerMove(header, { ...down, clientX: 200 });
  expect(frame()).toEqual([784, 16, 800, 800]);
  expect(document.body).not.toHaveClass('floating-window-active');
});

it('gets its size back after the app window was small for a while', () => {
  render(<Scene />);
  act(() => { setViewport(600, 500); window.dispatchEvent(new Event('resize')); });
  expect(frame()).toEqual([16, 16, 568, 468]);
  act(() => { setViewport(1600, 1000); window.dispatchEvent(new Event('resize')); });
  expect(frame()).toEqual([784, 16, 800, 800]);
});

it('opens at the default size when the saved one is unreadable', () => {
  window.localStorage.setItem(sizeKey, '{bad');
  render(<Scene />);
  expect(frame()).toEqual([784, 16, 800, 800]);
});

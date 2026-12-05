// @vitest-environment node

import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

let appleInterfaceStyle: string | undefined;
let appearanceNotification: (() => void) | undefined;
let nativeThemeUpdated: (() => void) | undefined;
let nativeShouldUseDarkColors = false;
const send = vi.fn();

vi.mock('electron', () => ({
  BrowserWindow: {
    getAllWindows: () => [{ isDestroyed: () => false, webContents: { send } }]
  },
  nativeTheme: {
    on: vi.fn((_name: string, callback: () => void) => {
      nativeThemeUpdated = callback;
    }),
    get shouldUseDarkColors() {
      return nativeShouldUseDarkColors;
    },
    themeSource: 'system'
  },
  systemPreferences: {
    getUserDefault: () => appleInterfaceStyle,
    subscribeNotification: (_name: string, callback: () => void) => {
      appearanceNotification = callback;
      return 1;
    }
  }
}));

import { loadSystemColorMode } from './nativeAppearance.js';

const hostPlatform = process.platform;

// These cases model the macOS appearance notification, whatever host runs them.
beforeAll(() => {
  Object.defineProperty(process, 'platform', { value: 'darwin' });
});

afterAll(() => {
  Object.defineProperty(process, 'platform', { value: hostPlatform });
});

beforeEach(() => {
  appleInterfaceStyle = undefined;
  nativeShouldUseDarkColors = false;
  send.mockClear();
});

it('reads host appearance and broadcasts later system changes', () => {
  appleInterfaceStyle = 'Dark';
  nativeShouldUseDarkColors = true;
  expect(loadSystemColorMode()).toBe('dark');

  appleInterfaceStyle = undefined;
  nativeShouldUseDarkColors = false;
  appearanceNotification?.();

  expect(send).toHaveBeenCalledWith('foliole:system-color-mode-changed', 'light');
});

it('broadcasts again when the native theme settles after a stale system notification', () => {
  appleInterfaceStyle = undefined;
  loadSystemColorMode();
  appearanceNotification?.();

  appleInterfaceStyle = 'Dark';
  nativeThemeUpdated?.();

  expect(send).toHaveBeenLastCalledWith('foliole:system-color-mode-changed', 'dark');
});

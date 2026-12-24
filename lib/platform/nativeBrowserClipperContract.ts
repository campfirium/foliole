import { NATIVE_COMMANDS } from './nativeCommands.js';

/** One browser whose extension the user allowed to save pages on this computer. */
export interface BrowserClipperConnection {
  browser: 'Chrome' | 'Edge';
  connectedAt: string;
  extensionId: string;
  id: string;
  /** False for an extension Foliole did not publish. */
  official: boolean;
}

export interface BrowserClipperState {
  connections: BrowserClipperConnection[];
  enabled: boolean;
  /** False while enabled when every port the extension looks at is taken. */
  listening: boolean;
}

export interface NativeBrowserClipperCommandMap {
  [NATIVE_COMMANDS.loadBrowserClipperState]: { args: undefined; result: BrowserClipperState };
  [NATIVE_COMMANDS.setBrowserClipperEnabled]: { args: { enabled: boolean }; result: BrowserClipperState };
  [NATIVE_COMMANDS.removeBrowserClipperConnection]: { args: { id: string }; result: BrowserClipperState };
}

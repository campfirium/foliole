import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';

export const NATIVE_BROWSER_CLIPPER_COMMAND_REGISTRY = [
  { command: NATIVE_COMMANDS.loadBrowserClipperState, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.setBrowserClipperEnabled, route: 'storage', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.removeBrowserClipperConnection, route: 'storage', capability: 'settingsMutation' }
] as const;

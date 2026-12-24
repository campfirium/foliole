import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { loadBrowserClipperState, removeBrowserClipperConnection, setBrowserClipperEnabled } from '../clipper/clipperRuntime.js';

import { asBoolean, asString } from './commandParsers.js';

export function handleBrowserClipperCommand(command: string, args: Record<string, unknown>) {
  if (command === NATIVE_COMMANDS.loadBrowserClipperState) return loadBrowserClipperState();
  if (command === NATIVE_COMMANDS.setBrowserClipperEnabled) return setBrowserClipperEnabled(asBoolean(args.enabled, 'enabled'));
  if (command === NATIVE_COMMANDS.removeBrowserClipperConnection) return removeBrowserClipperConnection(asString(args.id, 'id'));
  return undefined;
}

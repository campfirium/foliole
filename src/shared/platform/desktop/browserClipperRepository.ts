import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

/** Browser extensions connect to the desktop app only; other hosts get null. */
export function getBrowserClipperRepository() {
  const invoke = getRuntimeInvoke();
  if (!invoke) return null;
  return {
    load: () => invoke(NATIVE_COMMANDS.loadBrowserClipperState),
    remove: (id: string) => invoke(NATIVE_COMMANDS.removeBrowserClipperConnection, { id }),
    setEnabled: (enabled: boolean) => invoke(NATIVE_COMMANDS.setBrowserClipperEnabled, { enabled })
  };
}

import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { getRuntimeInvoke } from '../runtimeInvoke';

export async function loadReadwiseFolderImportNoticeFromRuntime(): Promise<boolean> {
  const invoke = getRuntimeInvoke();
  return invoke ? (await invoke(NATIVE_COMMANDS.loadReadwiseFolderImportNotice)).visible : false;
}

export async function dismissReadwiseFolderImportNoticeInRuntime(): Promise<void> {
  await getRuntimeInvoke()?.(NATIVE_COMMANDS.dismissReadwiseFolderImportNotice);
}

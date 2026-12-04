import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import type {
  NativeSourceManagementAction,
  NativeSourceManagementType
} from '../../lib/platform/nativeSourceManagementContract.js';
import { confirmSourceManagement, previewSourceManagement } from '../database/sourceManagement.js';
import { externalFolderScans } from '../externalFolderScanRuntime.js';

import { asString } from './commandParsers.js';

function input(args: Record<string, unknown>) {
  const action = asString(args.action, 'action') as NativeSourceManagementAction;
  if (action !== 'remove_source' && action !== 'replace_host') {
    throw new Error('source_management_action_invalid');
  }
  const sourceType = args.source_type === 'external' || args.source_type === 'watched'
    ? args.source_type as NativeSourceManagementType
    : null;
  return {
    action,
    ...(typeof args.host_name === 'string' ? { hostName: args.host_name } : {}),
    ...(typeof args.source_ref === 'string' ? { sourceRef: args.source_ref } : {}),
    ...(sourceType ? { sourceType } : {})
  };
}

function removeManagedSource(args: Record<string, unknown>) {
  const result = confirmSourceManagement(input(args));
  // A removed external folder must not keep being scanned.
  void externalFolderScans.dropOutdated()
    .catch((error) => console.error('[external-search] folder scan failed', error));
  return result;
}

export function handleSourceManagementCommand(command: string, args: Record<string, unknown>) {
  if (command === NATIVE_COMMANDS.previewSourceManagement) return previewSourceManagement(input(args));
  if (command === NATIVE_COMMANDS.confirmSourceManagement) return removeManagedSource(args);
  return undefined;
}

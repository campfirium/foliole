import type { ImportManagerSettings } from '../core/import/importManagerSettings.js';

import { NATIVE_COMMANDS } from './nativeCommands.js';
import type { NativeReadwiseImportRunResult } from './nativeImportContract.js';
import type {
  NativeReadwiseApiConnection,
  NativeReadwiseApiConnectionResult
} from './nativeReadwiseApiConnectionContract.js';
import type {
  NativeReadwiseApiScheduleStatus,
  NativeReadwiseReconcileCancelResult,
  NativeReadwiseReconcileResult
} from './nativeReadwiseApiImportContract.js';
import type {
  NativeReadwiseOriginalEpubActionState,
  NativeReadwiseOriginalEpubExportResult,
  NativeReadwiseOriginalEpubResult,
  NativeReadwisePdfOriginalActionState,
  NativeReadwisePdfOriginalResult,
  NativeReadwiseSourceResyncActionState,
  NativeReadwiseSourceResyncResult
} from './nativeReadwiseContract.js';
import type { NativeReadwiseHostAssignment, NativeReadwiseJoinDecision } from './nativeReadwiseHostContract.js';
import type {
  NativeReadwiseSourceCutoverPreview,
  NativeReadwiseSourceCutoverResult
} from './nativeReadwiseSourceCutoverContract.js';

export type NativeReadwiseCommandMap = {
  [NATIVE_COMMANDS.loadReadwiseApiConnection]: {
    args: undefined;
    result: NativeReadwiseApiConnection;
  };
  [NATIVE_COMMANDS.loadReadwiseApiScheduleStatus]: {
    args: undefined;
    result: NativeReadwiseApiScheduleStatus;
  };
  [NATIVE_COMMANDS.connectReadwiseApiFromClipboard]: {
    args: { connection_intent?: 'migration' | 'normal' } | undefined;
    result: NativeReadwiseApiConnectionResult;
  };
  [NATIVE_COMMANDS.loadReadwiseFolderImportNotice]: {
    args: undefined;
    result: { visible: boolean };
  };
  [NATIVE_COMMANDS.dismissReadwiseFolderImportNotice]: {
    args: undefined;
    result: null;
  };
  [NATIVE_COMMANDS.previewReadwiseSourceCutover]: {
    args: { count_unrecognized?: boolean } | undefined;
    result: NativeReadwiseSourceCutoverPreview;
  };
  [NATIVE_COMMANDS.runReadwiseSourceCutover]: {
    args: undefined;
    result: NativeReadwiseSourceCutoverResult;
  };
  [NATIVE_COMMANDS.disconnectReadwiseApi]: {
    args: undefined;
    result: NativeReadwiseApiConnectionResult;
  };
  [NATIVE_COMMANDS.loadReadwiseHostAssignment]: {
    args: undefined;
    result: NativeReadwiseHostAssignment;
  };
  [NATIVE_COMMANDS.activateReadwiseOnThisHost]: {
    args: undefined;
    result: NativeReadwiseHostAssignment;
  };
  [NATIVE_COMMANDS.resolveReadwiseJoinDecision]: {
    args: undefined;
    result: NativeReadwiseJoinDecision;
  };
  [NATIVE_COMMANDS.selectReadwiseImportDevice]: {
    args: { device_id: string };
    result: NativeReadwiseHostAssignment;
  };
  [NATIVE_COMMANDS.runReadwiseReaderImport]: {
    args: { settings?: ImportManagerSettings } | undefined;
    result: NativeReadwiseImportRunResult;
  };
  [NATIVE_COMMANDS.runReadwiseApiReconcile]: {
    args: undefined;
    result: NativeReadwiseReconcileResult;
  };
  [NATIVE_COMMANDS.cancelReadwiseApiReconcile]: {
    args: undefined;
    result: NativeReadwiseReconcileCancelResult;
  };
  [NATIVE_COMMANDS.loadReadwiseOriginalEpubActionState]: {
    args: { node_id: string };
    result: NativeReadwiseOriginalEpubActionState;
  };
  [NATIVE_COMMANDS.useReadwiseOriginalEpub]: {
    args: { node_id: string };
    result: NativeReadwiseOriginalEpubResult;
  };
  [NATIVE_COMMANDS.exportReadwiseOriginalEpub]: {
    args: { node_id: string };
    result: NativeReadwiseOriginalEpubExportResult;
  };
  [NATIVE_COMMANDS.loadReadwiseSourceResyncActionState]: {
    args: { node_id: string };
    result: NativeReadwiseSourceResyncActionState;
  };
  [NATIVE_COMMANDS.resyncReadwiseSource]: {
    args: { node_id: string };
    result: NativeReadwiseSourceResyncResult;
  };
  [NATIVE_COMMANDS.loadReadwisePdfOriginalActionState]: {
    args: { node_id: string };
    result: NativeReadwisePdfOriginalActionState;
  };
  [NATIVE_COMMANDS.getReadwisePdfOriginal]: {
    args: { node_id: string };
    result: NativeReadwisePdfOriginalResult;
  };
};

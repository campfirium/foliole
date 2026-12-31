import { create } from 'zustand';

import { readUnsupportedImportFiles } from '../../../lib/core/import/unsupportedImportFiles';
import type {
  RuntimeDirectoryImportResult,
  RuntimeTextImportResult
} from '../../shared/platform/importExecutionRuntimeRepository';

type UnsupportedImportEntry = 'clipboard' | 'file' | 'folder';

export const useFormalImportUnsupportedNotice = create<{
  entry: UnsupportedImportEntry;
  names: string[];
}>(() => ({ entry: 'file', names: [] }));

export function notifyFormalImportUnsupported(entry: UnsupportedImportEntry, names: string[] | null | undefined) {
  if (names?.length) useFormalImportUnsupportedNotice.setState({ entry, names });
}

export function notifyFormalImportResultUnsupported(result: RuntimeTextImportResult | RuntimeDirectoryImportResult) {
  notifyFormalImportUnsupported('entries' in result ? 'folder' : 'clipboard', result.unsupportedFiles);
}

/** Only the clipboard import refuses every file by failing. */
export function notifyFormalImportErrorUnsupported(error: unknown) {
  notifyFormalImportUnsupported('clipboard', readUnsupportedImportFiles(error));
}

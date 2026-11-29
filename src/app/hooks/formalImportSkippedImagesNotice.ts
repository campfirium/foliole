import { create } from 'zustand';

import type {
  RuntimeDirectoryImportResult,
  RuntimeTextImportResult
} from '../../shared/platform/importExecutionRuntimeRepository';

export const useFormalImportSkippedImagesNotice = create<{
  documents: NonNullable<RuntimeTextImportResult['skippedImages']>;
}>(() => ({ documents: [] }));

export function notifyFormalImportSkippedImages(result: RuntimeTextImportResult | RuntimeDirectoryImportResult) {
  const documents = ('entries' in result ? result.entries : [result]).flatMap(entry => entry.skippedImages ?? []);
  if (documents.length) useFormalImportSkippedImagesNotice.setState({ documents });
}

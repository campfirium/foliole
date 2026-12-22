import { createDefaultReadwiseReaderConfig } from '../../../lib/core/import/readwiseReaderSettings';
import type { NativeReadwiseImportRunResult } from '../../../lib/platform/nativeImportContract';

export function createReadwiseImportRunResult(): NativeReadwiseImportRunResult {
  return {
    completed_at: '2026-05-11T00:01:00.000Z',
    entry_count: 1,
    failed_count: 0,
    imported_count: 1,
    source_count: 4,
    skipped_count: 0,
    status: 'completed'
  };
}

export function createEnabledReadwiseConfig() {
  return {
    ...createDefaultReadwiseReaderConfig(),
    enabled: true,
    validatedAt: '2026-05-11T00:00:00.000Z'
  };
}

export function createDeferredReadwiseImportRunResult() {
  let resolve!: (value: ReturnType<typeof createReadwiseImportRunResult>) => void;
  const promise = new Promise<ReturnType<typeof createReadwiseImportRunResult>>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

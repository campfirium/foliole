type KeepImportProgressPhase = 'indexing' | 'scanning' | 'writing' | 'source_completed';

export interface KeepImportProgressEvent {
  currentSourcePath: string | null;
  importWriteElapsedMs?: number;
  indexFailedCount?: number;
  indexElapsedMs?: number;
  indexPendingCount?: number;
  indexProcessedCount?: number;
  indexTotalCount?: number;
  phase: KeepImportProgressPhase;
  sourceProcessedCount: number;
  sourceTotalCount: number;
}

export type KeepImportProgressSink = (event: KeepImportProgressEvent) => void;

export function throwIfKeepImportAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('AbortError', 'AbortError');
  }
}

export function isKeepImportAbortError(error: unknown) {
  return error instanceof Error && (error.name === 'AbortError' || error.message === 'AbortError');
}

export async function yieldKeepImportRunner(signal?: AbortSignal) {
  throwIfKeepImportAborted(signal);
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
  throwIfKeepImportAborted(signal);
}

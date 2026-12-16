import type { NativeApplyAttachmentCompressionResult, NativeUsedAttachment } from '../../../../lib/platform/nativeAttachmentListContract';
import type { PdfCompressMode, PdfCompressOutcome } from '../../pdf/compress/pdfCompressEngine';

export type BatchSkipReason = 'alreadyCompressed' | 'editing' | 'failed' | 'noText' | 'notSmaller' | 'protected' | 'unsupported';

export interface BatchCompressReport {
  compressed: number;
  freedBytes: number;
  /** The last original saved to Downloads, for Show in Folder; null when nothing was saved. */
  originalPath: string | null;
  skipped: { name: string; reason: BatchSkipReason }[];
  stopped: boolean;
}

export interface BatchCompressProgress {
  index: number;
  name: string;
  total: number;
}

/** New bytes for the file, or why it is left as it is. */
export type BatchCompressResult = { bytes: Uint8Array } | { skip: BatchSkipReason };

export interface BatchCompressDeps {
  apply(file: NativeUsedAttachment, bytes: Uint8Array): Promise<NativeApplyAttachmentCompressionResult | null>;
  compress(file: NativeUsedAttachment, mode: PdfCompressMode): { cancel(): void; done: Promise<BatchCompressResult> };
}

/** A PDF tier's verdict: a protected file or one without text for text-only is left alone. */
export function pdfCompressResult(outcome: PdfCompressOutcome | null, mode: PdfCompressMode): BatchCompressResult {
  if (!outcome) return { skip: 'failed' };
  if (outcome.blockedReason) return { skip: 'protected' };
  if (mode === 'textOnly' && !outcome.hasText) return { skip: 'noText' };
  return { bytes: outcome.bytes };
}

/**
 * Compresses files one at a time and replaces each before starting the next, so a stop keeps what is done. A file
 * that cannot shrink or is being edited is left as it is. The mode applies to PDFs; images are always compressed.
 */
export function runBatchCompress(
  files: readonly NativeUsedAttachment[],
  mode: PdfCompressMode,
  deps: BatchCompressDeps,
  onProgress: (progress: BatchCompressProgress) => void
) {
  const report: BatchCompressReport = { compressed: 0, freedBytes: 0, originalPath: null, skipped: [], stopped: false };
  let cancelCurrent: (() => void) | null = null;
  const skip = (file: NativeUsedAttachment, reason: BatchSkipReason) => report.skipped.push({ name: file.name, reason });

  const compressOne = async (file: NativeUsedAttachment) => {
    if (file.kind === 'pdf' && mode === 'smaller' && file.already_compressed) return skip(file, 'alreadyCompressed');
    const run = deps.compress(file, mode);
    cancelCurrent = run.cancel;
    const result = await run.done.catch((): BatchCompressResult => ({ skip: 'failed' }));
    cancelCurrent = null;
    if (report.stopped) return;
    if ('skip' in result) return skip(file, result.skip);
    if (result.bytes.byteLength >= file.size_bytes) return skip(file, 'notSmaller');
    const applied = await deps.apply(file, result.bytes).catch(() => null);
    if (applied?.status === 'applied') {
      report.compressed += 1;
      report.freedBytes += file.size_bytes - result.bytes.byteLength;
      report.originalPath = applied.original_path;
    } else {
      skip(file, applied?.status === 'editing' ? 'editing' : 'failed');
    }
  };

  const done = (async () => {
    for (const [index, file] of files.entries()) {
      if (report.stopped) break;
      onProgress({ index: index + 1, name: file.name, total: files.length });
      await compressOne(file);
    }
    return report;
  })();

  return {
    done,
    stop() {
      report.stopped = true;
      cancelCurrent?.();
    }
  };
}

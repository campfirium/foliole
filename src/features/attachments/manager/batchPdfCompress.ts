import type { NativeApplyAttachmentPdfCompressionResult, NativeUsedAttachment } from '../../../../lib/platform/nativeAttachmentListContract';
import type { PdfCompressMode, PdfCompressOutcome } from '../../pdf/compress/pdfCompressEngine';

export type BatchSkipReason = 'alreadyCompressed' | 'editing' | 'failed' | 'noText' | 'notSmaller' | 'protected';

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

export interface BatchCompressDeps {
  apply(file: NativeUsedAttachment, bytes: Uint8Array): Promise<NativeApplyAttachmentPdfCompressionResult | null>;
  /** Resolves null when the file cannot be read or compressing it fails. */
  compress(file: NativeUsedAttachment, mode: PdfCompressMode): { cancel(): void; done: Promise<PdfCompressOutcome | null> };
}

function skipReason(file: NativeUsedAttachment, mode: PdfCompressMode, outcome: PdfCompressOutcome | null): BatchSkipReason | null {
  if (!outcome) return 'failed';
  if (outcome.blockedReason) return 'protected';
  if (mode === 'textOnly' && !outcome.hasText) return 'noText';
  return outcome.bytes.byteLength < file.size_bytes ? null : 'notSmaller';
}

/**
 * Compresses PDFs one at a time and replaces each before starting the next, so a stop keeps what is done.
 * A file that cannot shrink, has no text layer for text-only, or is being edited is left as it is.
 */
export function runBatchPdfCompress(
  files: readonly NativeUsedAttachment[],
  mode: PdfCompressMode,
  deps: BatchCompressDeps,
  onProgress: (progress: BatchCompressProgress) => void
) {
  const report: BatchCompressReport = { compressed: 0, freedBytes: 0, originalPath: null, skipped: [], stopped: false };
  let cancelCurrent: (() => void) | null = null;
  const skip = (file: NativeUsedAttachment, reason: BatchSkipReason) => report.skipped.push({ name: file.name, reason });

  const compressOne = async (file: NativeUsedAttachment) => {
    if (mode === 'smaller' && file.already_compressed) return skip(file, 'alreadyCompressed');
    const run = deps.compress(file, mode);
    cancelCurrent = run.cancel;
    const outcome = await run.done.catch(() => null);
    cancelCurrent = null;
    if (report.stopped) return;
    const reason = skipReason(file, mode, outcome);
    if (reason || !outcome) return skip(file, reason ?? 'failed');
    const result = await deps.apply(file, outcome.bytes).catch(() => null);
    if (result?.status === 'applied') {
      report.compressed += 1;
      report.freedBytes += file.size_bytes - outcome.bytes.byteLength;
      report.originalPath = result.original_path;
    } else {
      skip(file, result?.status === 'editing' ? 'editing' : 'failed');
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

import { resolvePdfJsResourceUrl } from '../../../shared/platform/runtime/pdfDocumentOptions';

import type { PdfCompressMode, PdfCompressOutcome } from './pdfCompressEngine';

export type PdfCompressTierMessage =
  | { mode: PdfCompressMode; ok: true; outcome: PdfCompressOutcome }
  | { mode: PdfCompressMode; ok: false };

type WorkerMessage =
  | (Omit<PdfCompressOutcome, 'bytes'> & { bytes: ArrayBuffer; mode: PdfCompressMode; ok: true })
  | { error: string; mode: PdfCompressMode; ok: false }
  | { done: true };

export interface PdfCompressRun {
  cancel(): void;
  done: Promise<void>;
}

/**
 * Hands the original to one worker, which computes the tiers in order and reports each as it finishes.
 * The buffer is transferred, so the page keeps no copy of the original; closing the panel stops the worker.
 */
export function startPdfCompression(
  original: ArrayBuffer,
  modes: readonly PdfCompressMode[],
  onTier: (message: PdfCompressTierMessage) => void
): PdfCompressRun {
  const worker = new Worker(new URL('./pdfCompress.worker.ts', import.meta.url), { type: 'module' });
  const reported = new Set<PdfCompressMode>();
  let finish: (() => void) | null = null;
  const done = new Promise<void>((resolve) => { finish = resolve; });
  const failRemaining = () => {
    for (const mode of modes) if (!reported.has(mode)) onTier({ mode, ok: false });
  };
  worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
    const data = event.data;
    if ('done' in data) {
      worker.terminate();
      finish?.();
      return;
    }
    reported.add(data.mode);
    if (data.ok) {
      const outcome: PdfCompressOutcome = {
        ...(data.blockedReason ? { blockedReason: data.blockedReason } : {}),
        bytes: new Uint8Array(data.bytes),
        hadInvisibleText: data.hadInvisibleText,
        hasText: data.hasText,
        imagePages: data.imagePages,
        imagesChanged: data.imagesChanged,
        pageCount: data.pageCount,
        stats: data.stats
      };
      onTier({ mode: data.mode, ok: true, outcome });
    } else {
      onTier({ mode: data.mode, ok: false });
    }
  };
  worker.onerror = () => {
    worker.terminate();
    failRemaining();
    finish?.();
  };
  worker.postMessage({ bytes: original, modes, wasmUrl: resolvePdfJsResourceUrl('wasm/').toString() }, [original]);
  return {
    cancel() {
      worker.terminate();
      finish?.();
    },
    done
  };
}

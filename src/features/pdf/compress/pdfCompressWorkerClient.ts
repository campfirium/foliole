import { resolvePdfJsResourceUrl } from '../../../shared/platform/runtime/pdfDocumentOptions';

import type { PdfCompressMode, PdfCompressOutcome } from './pdfCompressEngine';

export interface PdfCompressRun {
  cancel(): void;
  result: Promise<PdfCompressOutcome>;
}

/** Each run gets its own worker, so the three choices compute side by side and closing the panel stops them. */
export function startPdfCompression(original: Uint8Array, mode: PdfCompressMode): PdfCompressRun {
  const worker = new Worker(new URL('./pdfCompress.worker.ts', import.meta.url), { type: 'module' });
  let settle: ((value: PdfCompressOutcome) => void) | null = null;
  let fail: ((error: Error) => void) | null = null;
  const result = new Promise<PdfCompressOutcome>((resolve, reject) => {
    settle = resolve;
    fail = reject;
  });
  worker.onmessage = (event: MessageEvent<(Omit<PdfCompressOutcome, 'bytes'> & { bytes: ArrayBuffer; ok: true }) | { error: string; ok: false }>) => {
    worker.terminate();
    if (event.data.ok) settle?.({ ...event.data, bytes: new Uint8Array(event.data.bytes) });
    else fail?.(new Error(event.data.error));
  };
  worker.onerror = (event) => {
    worker.terminate();
    fail?.(new Error(event.message || 'pdf_compress_worker_failed'));
  };
  const bytes = original.slice().buffer;
  worker.postMessage({ bytes, mode, wasmUrl: resolvePdfJsResourceUrl('wasm/').toString() }, [bytes]);
  return {
    cancel() {
      worker.terminate();
      fail?.(new Error('pdf_compress_cancelled'));
    },
    result
  };
}

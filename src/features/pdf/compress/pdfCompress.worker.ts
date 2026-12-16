import { configurePdfCompressDecoders, pdfCompressCanvasCodec } from './pdfCompressCanvasCodec';
import { compressPdf, type PdfCompressMode } from './pdfCompressEngine';

interface PdfCompressRequest { bytes: ArrayBuffer; modes: PdfCompressMode[]; wasmUrl: string }

/** One worker holds the only copy of the original and computes every tier in turn. */
self.onmessage = async (event: MessageEvent<PdfCompressRequest>) => {
  configurePdfCompressDecoders(event.data.wasmUrl);
  const original = new Uint8Array(event.data.bytes);
  for (const mode of event.data.modes) {
    try {
      const outcome = await compressPdf(original, mode, pdfCompressCanvasCodec);
      const bytes = outcome.bytes.slice().buffer;
      self.postMessage({ ...outcome, bytes, mode, ok: true }, { transfer: [bytes] });
      if (outcome.blockedReason) break;
    } catch (error) {
      self.postMessage({ error: error instanceof Error ? error.message : String(error), mode, ok: false });
    }
  }
  self.postMessage({ done: true });
};

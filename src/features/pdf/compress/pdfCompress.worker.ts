import { configurePdfCompressDecoders, pdfCompressCanvasCodec } from './pdfCompressCanvasCodec';
import { compressPdf, type PdfCompressMode } from './pdfCompressEngine';

interface PdfCompressRequest { bytes: ArrayBuffer; mode: PdfCompressMode; wasmUrl: string }

self.onmessage = async (event: MessageEvent<PdfCompressRequest>) => {
  try {
    configurePdfCompressDecoders(event.data.wasmUrl);
    const outcome = await compressPdf(new Uint8Array(event.data.bytes), event.data.mode, pdfCompressCanvasCodec);
    const bytes = outcome.bytes.slice().buffer;
    self.postMessage({ ...outcome, bytes, ok: true }, { transfer: [bytes] });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error), ok: false });
  }
};

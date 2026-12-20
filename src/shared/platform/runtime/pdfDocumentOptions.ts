import { getDemoRuntimeState } from './demoRuntime';

const PDFJS_RESOURCE_PUBLIC_PATH = 'pdfjs-resources';

/**
 * Builds with a relative base (desktop, companion) resolve resources next to the page. The web Demo is served
 * from an absolute base while its pages live under locale routes, so its resources resolve from that base.
 */
export function resolvePdfJsResourceUrl(relativePath: string) {
  const baseUrl = globalThis.document?.baseURI ?? globalThis.location?.href ?? 'http://127.0.0.1/';
  const configuredBase = import.meta.env.BASE_URL ?? './';
  const prefix = configuredBase.startsWith('/') && configuredBase !== '/' ? configuredBase.replace(/\/?$/, '/') : './';
  return new URL(`${prefix}${PDFJS_RESOURCE_PUBLIC_PATH}/${relativePath}`, baseUrl);
}

function resourceUrl(group: string) {
  return resolvePdfJsResourceUrl(`${group}/`).toString();
}

// Read the file by byte range on demand. With the pdf.js defaults the whole file is streamed into memory in the
// background, so a 300 MB PDF costs about 300 MB of renderer memory however few pages are read.
export const PDF_DOCUMENT_OPTIONS = Object.freeze({
  cMapPacked: true,
  cMapUrl: resourceUrl('cmaps'),
  disableAutoFetch: true,
  disableStream: true,
  iccUrl: resourceUrl('iccs'),
  standardFontDataUrl: resourceUrl('standard_fonts'),
  wasmUrl: resourceUrl('wasm')
});

// The web Demo reads small files over the network, where every byte range costs a round trip.
const DEMO_PDF_DOCUMENT_OPTIONS = Object.freeze({
  ...PDF_DOCUMENT_OPTIONS,
  disableAutoFetch: false,
  disableRange: true,
  disableStream: false
});

export function getPdfDocumentOptions() {
  return getDemoRuntimeState().isDemo ? DEMO_PDF_DOCUMENT_OPTIONS : PDF_DOCUMENT_OPTIONS;
}

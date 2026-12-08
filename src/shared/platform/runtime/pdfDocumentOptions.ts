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

export const PDF_DOCUMENT_OPTIONS = Object.freeze({
  cMapPacked: true,
  cMapUrl: resourceUrl('cmaps'),
  iccUrl: resourceUrl('iccs'),
  standardFontDataUrl: resourceUrl('standard_fonts'),
  wasmUrl: resourceUrl('wasm')
});

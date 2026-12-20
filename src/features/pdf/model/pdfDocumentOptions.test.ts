import { describe, expect, it } from 'vitest';

import { installDemoRuntimeController, getDemoRuntimeState } from '../../../shared/platform/runtime/demoRuntime';

import { getPdfDocumentOptions, PDF_DOCUMENT_OPTIONS } from './pdfDocumentOptions';

describe('PDF document options', () => {
  it('provides every external PDF.js resource family from the renderer base URL', () => {
    expect(PDF_DOCUMENT_OPTIONS).toEqual({
      cMapPacked: true,
      cMapUrl: new URL('./pdfjs-resources/cmaps/', document.baseURI).toString(),
      disableAutoFetch: true,
      disableStream: true,
      iccUrl: new URL('./pdfjs-resources/iccs/', document.baseURI).toString(),
      standardFontDataUrl: new URL('./pdfjs-resources/standard_fonts/', document.baseURI).toString(),
      wasmUrl: new URL('./pdfjs-resources/wasm/', document.baseURI).toString()
    });
  });

  it('downloads the whole file only in the web Demo', () => {
    expect(getPdfDocumentOptions()).toBe(PDF_DOCUMENT_OPTIONS);
    const state = getDemoRuntimeState();
    installDemoRuntimeController({
      clearLocalData: () => Promise.resolve(false),
      continueToNextPreviewDay: () => undefined,
      getNowIso: realNow => realNow.toISOString(),
      getState: () => ({ ...state, isDemo: true }),
      importMarkdown: () => Promise.resolve({ ignoredCount: 0, importedTopicCount: 0 }),
      subscribe: () => () => undefined
    });
    expect(getPdfDocumentOptions()).toMatchObject({ disableAutoFetch: false, disableRange: true, disableStream: false });
  });
});

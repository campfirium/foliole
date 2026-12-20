import { useLayoutEffect, useRef } from 'react';
import { usePageContext } from 'react-pdf';
// eslint-disable-next-line import/order -- React-PDF must initialize the PDF.js core before the viewer evaluates.
import { TextLayerBuilder } from 'pdfjs-dist/web/pdf_viewer.mjs';

import { applyPdfTextLayerReadingOrder } from '../../features/pdf/model/pdfTextLayerReadingOrder';

export function PdfOfficialTextLayer() {
  const context = usePageContext();
  const callbacks = useRef(context);
  callbacks.current = context;
  const host = useRef<HTMLDivElement | null>(null);
  const page = context?.page;
  const rotate = context?.rotate;
  const scale = context?.scale;

  useLayoutEffect(() => {
    const container = host.current;
    if (!container || !page || rotate === undefined || scale === undefined) return;
    let cancelled = false;
    container.dataset.pdfTextLayerState = 'loading';
    const layer = new TextLayerBuilder({
      pdfPage: page,
      onAppend: (element: HTMLDivElement) => {
        if (!cancelled) container.append(element);
      }
    });
    void Promise.all([
      page.getTextContent(),
      layer.render({
        // @ts-expect-error PDF.js 6.3 accepts null images in its own viewer but omits null from the declaration.
        images: null,
        viewport: page.getViewport({ scale, rotation: rotate }),
        textContentParams: { includeMarkedContent: true, disableNormalization: false }
      })
    ]).then(([textContent]) => {
      if (cancelled) return;
      applyPdfTextLayerReadingOrder(layer.div, textContent, page.getViewport({ scale: 1 }).transform);
      container.dataset.pdfTextLayerState = 'ready';
      container.dispatchEvent(new Event('pdftextlayerready', { bubbles: true }));
      callbacks.current?.onGetTextSuccess?.(textContent);
      callbacks.current?.onRenderTextLayerSuccess?.();
    }).catch((error: unknown) => {
      if (!cancelled && error instanceof Error && error.name !== 'AbortException') {
        container.dataset.pdfTextLayerState = 'failed';
        callbacks.current?.onRenderTextLayerError?.(error);
        console.error('PDF text layer rendering failed', error);
      }
    });
    return () => {
      cancelled = true;
      layer.cancel();
      layer.div.remove();
    };
  }, [page, rotate, scale]);

  return <div ref={host} className="absolute inset-0" data-testid="pdf-official-text-layer" />;
}

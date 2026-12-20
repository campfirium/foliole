import { useCallback, useRef, type ComponentProps } from 'react';
import { Page } from 'react-pdf';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { resolvePdfCropScale, type PdfCropBox } from '../model/pdfAutoCrop';
import { notePdfReaderTextLayer } from '../model/pdfReaderSession';
import { applyPdfTextLayerReadingOrder } from '../model/pdfTextLayerReadingOrder';

import { useSimplePdfCropMeasurement } from './useSimplePdfCropMeasurement';

type PdfPageProps = ComponentProps<typeof Page>;
type LoadedPdfPage = Parameters<NonNullable<PdfPageProps['onLoadSuccess']>>[0];

// react-pdf may draw a short page's text layer before it reports the text, so whichever comes last applies the order.
function usePdfReadingOrder(pageRef: { current: HTMLDivElement | null }) {
  const page = useRef<LoadedPdfPage | null>(null);
  const textContent = useRef<unknown>(null);
  const applyReadingOrder = useCallback(() => {
    const layer = pageRef.current?.querySelector<HTMLElement>('.textLayer');
    if (layer && page.current && textContent.current) {
      applyPdfTextLayerReadingOrder(layer, textContent.current, page.current.getViewport({ scale: 1 }).transform);
    }
  }, [pageRef]);
  return {
    applyReadingOrder,
    onGetTextSuccess: (content: unknown) => { textContent.current = content; applyReadingOrder(); },
    onLoadSuccess: (loaded: LoadedPdfPage) => { page.current = loaded; applyReadingOrder(); }
  };
}

export function SimplePdfPage(props: {
  cropBox: PdfCropBox | null;
  isFocused: boolean;
  onCropBoxChange(cropBox: PdfCropBox | null): void;
  onLayoutReady?(): void;
  pageNumber: number;
  rotation?: number;
  width: number | undefined;
}) {
  const rotation = props.rotation ?? 0;
  const t = useTranslation();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const onCropTextLayerReady = useSimplePdfCropMeasurement({ ...props, pageRef, rotation });
  const { applyReadingOrder, ...readingOrderSources } = usePdfReadingOrder(pageRef);
  const drawn = useRef<{ width: number | undefined } | null>(null);
  // Stable per page and width like the measurement callback, or react-pdf would redraw the text layer each render.
  const onTextLayerReady = useCallback(() => {
    notePdfReaderTextLayer(drawn.current !== null && drawn.current.width === props.width);
    drawn.current = { width: props.width };
    applyReadingOrder();
    onCropTextLayerReady();
  }, [applyReadingOrder, onCropTextLayerReady, props.width]);
  const width = props.width ?? 1;
  const cropScale = props.cropBox ? resolvePdfCropScale(width, props.cropBox) : 1;
  const cropWidth = props.cropBox ? (props.cropBox.right - props.cropBox.left) * cropScale : props.width;
  const cropHeight = props.cropBox ? (props.cropBox.bottom - props.cropBox.top) * cropScale : undefined;
  return (
    <div
      aria-current={props.isFocused ? 'page' : undefined}
      className={`flex flex-col ${props.isFocused ? 'gap-1 outline outline-2 outline-offset-[-2px] outline-companion-accent' : ''}`}
      data-pdf-page={props.pageNumber}
      style={{ width: cropWidth }}
    >
      {props.isFocused ? (
        <span className="self-end rounded-full border border-companion-accent bg-companion-accent-soft px-2 py-1 text-xs font-semibold text-companion-accent">
          {t('companion.search.pdfPage', { page: props.pageNumber })}
        </span>
      ) : null}
      <div className="overflow-hidden bg-companion-surface shadow-page" style={{ height: cropHeight, width: cropWidth }}>
        <div ref={pageRef} style={props.cropBox ? { marginLeft: -props.cropBox.left * cropScale, marginTop: -props.cropBox.top * cropScale, transform: `scale(${cropScale})`, transformOrigin: 'top left' } : undefined}>
          <Page
            {...readingOrderSources}
            inputRef={pageRef}
            onRenderTextLayerSuccess={onTextLayerReady}
            pageNumber={props.pageNumber}
            renderAnnotationLayer
            rotate={rotation}
            renderTextLayer
            {...(props.width !== undefined ? { width: props.width } : {})}
          />
        </div>
      </div>
    </div>
  );
}

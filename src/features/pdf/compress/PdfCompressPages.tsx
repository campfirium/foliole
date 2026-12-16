import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';

import { ChevronDown, ChevronUp } from 'lucide-react';
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Document, Page } from 'react-pdf';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { PDF_DOCUMENT_OPTIONS } from '../model/pdfDocumentOptions';
import { configurePdfWorker } from '../model/pdfWorker';

configurePdfWorker();

const PAGE_GAP = 12;
const PANE_PADDING = 16;

interface PageBox { height: number; top: number }

interface PdfPageSizesSource {
  getPage(page: number): Promise<{ rotate: number; view: number[] }>;
  numPages: number;
}

/** Both columns lay pages out from the original's page sizes, which compression keeps, so equal scroll offsets line up. */
async function readPageRatios(pdf: PdfPageSizesSource) {
  const ratios: number[] = [];
  for (let page = 1; page <= pdf.numPages; page += 1) {
    const { rotate, view } = await pdf.getPage(page);
    const width = Math.abs((view[2] ?? 1) - (view[0] ?? 0)) || 1;
    const height = Math.abs((view[3] ?? 1) - (view[1] ?? 0)) || 1;
    ratios.push(rotate % 180 === 0 ? height / width : width / height);
  }
  return ratios;
}

function layoutPages(ratios: number[], pageWidth: number) {
  let top = PANE_PADDING;
  const boxes: PageBox[] = ratios.map((ratio) => {
    const box = { height: Math.round(pageWidth * ratio), top };
    top += box.height + PAGE_GAP;
    return box;
  });
  return { boxes, total: top + PANE_PADDING };
}

function useElementSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ height: 0, width: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const update = () => setSize({ height: element.clientHeight, width: element.clientWidth });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

function visiblePages(boxes: PageBox[], scrollTop: number, viewport: number) {
  const from = scrollTop - viewport;
  const to = scrollTop + viewport * 2;
  return boxes.flatMap((box, index) => (box.top + box.height >= from && box.top <= to ? [index + 1] : []));
}

function PaneLabel(props: { title: string; value: string }) {
  return (
    <div className="flex h-8 flex-none items-center gap-1.5 px-4 pt-1 text-[11px] font-medium text-foreground/45">
      <span>{props.title}</span>
      <span aria-hidden="true" className="text-foreground/25">·</span>
      <span className="text-foreground/35">{props.value}</span>
    </div>
  );
}

function PagePlaceholder(props: { box: PageBox; label?: string; left: number; width: number }) {
  return (
    <div
      className="absolute flex items-center justify-center bg-white/70 text-ui-xs text-foreground/35 shadow-page"
      style={{ height: props.box.height, left: props.left, top: props.box.top, width: props.width }}
    >
      {props.label ?? null}
    </div>
  );
}

function PaneScroller(props: {
  boxes: PageBox[];
  /** The original streams from its attachment URL; the compressed result is in memory. */
  source: string | Uint8Array | null;
  onDocumentLoad?: (pdf: PdfPageSizesSource) => void;
  pendingLabel: string;
  onScroll: (element: HTMLDivElement) => void;
  pageWidth: number;
  scrollRef: RefObject<HTMLDivElement | null>;
  scrollTop: number;
  total: number;
  viewport: number;
  width: number;
}) {
  const file = useMemo(() => (typeof props.source === 'string' || !props.source ? props.source : { data: props.source.slice() }), [props.source]);
  const left = Math.max(PANE_PADDING, (props.width - props.pageWidth) / 2);
  const pages = visiblePages(props.boxes, props.scrollTop, props.viewport);
  return (
    <div className="min-h-0 flex-1 overflow-auto" onScroll={(event) => props.onScroll(event.currentTarget)} ref={props.scrollRef}>
      <div className="relative" style={{ height: props.total, width: Math.max(props.width, props.pageWidth + PANE_PADDING * 2) }}>
        {file ? (
          <Suspense fallback={null}>
            <Document file={file} loading={null} options={PDF_DOCUMENT_OPTIONS} {...(props.onDocumentLoad ? { onLoadSuccess: props.onDocumentLoad } : {})}>
              {pages.map((page) => {
                const box = props.boxes[page - 1]!;
                return (
                  <div className="absolute overflow-hidden bg-white shadow-page" key={page}
                    style={{ height: box.height, left, top: box.top, width: props.pageWidth }}>
                    <Suspense fallback={null}>
                      <Page loading={null} pageNumber={page} renderAnnotationLayer={false} renderTextLayer={false} width={props.pageWidth} />
                    </Suspense>
                  </div>
                );
              })}
            </Document>
          </Suspense>
        ) : pages.map((page) => (
          <PagePlaceholder box={props.boxes[page - 1]!} key={page} label={props.pendingLabel} left={left} width={props.pageWidth} />
        ))}
      </div>
    </div>
  );
}

function ImageRuler(props: {
  boxes: PageBox[];
  imagePages: number[];
  onJump: (top: number) => void;
  scrollTop: number;
  total: number;
  viewport: number;
}) {
  const t = useTranslation();
  const tops = props.imagePages.map((page) => props.boxes[page - 1]?.top ?? 0);
  const next = tops.find((top) => top > props.scrollTop + 10);
  const previous = [...tops].reverse().find((top) => top < props.scrollTop - 10);
  const percent = (value: number) => `${props.total > 0 ? (value / props.total) * 100 : 0}%`;
  return (
    <div className="flex h-full flex-col items-center py-1">
      <button aria-label={t('desktop.pdf.compress.previousImagePage')} className="p-1 text-foreground/45 enabled:hover:text-foreground/80 disabled:opacity-30"
        disabled={previous === undefined} onClick={() => previous !== undefined && props.onJump(previous)} type="button">
        <ChevronUp size={14} />
      </button>
      <div className="relative w-3 flex-1">
        <div className="absolute inset-x-0 rounded-sm bg-foreground/[0.08]"
          style={{ height: percent(props.viewport), top: percent(props.scrollTop) }} />
        {tops.map((top) => (
          <div className="absolute inset-x-0.5 h-0.5 rounded-full bg-[var(--role-accent,#2d6a4f)]/60" key={top} style={{ top: percent(top) }} />
        ))}
      </div>
      <button aria-label={t('desktop.pdf.compress.nextImagePage')} className="p-1 text-foreground/45 enabled:hover:text-foreground/80 disabled:opacity-30"
        disabled={next === undefined} onClick={() => next !== undefined && props.onJump(next)} type="button">
        <ChevronDown size={14} />
      </button>
    </div>
  );
}

export function PdfCompressPages(props: {
  /** The compressed result, or the original URL itself when the PDF stays unchanged. */
  compressed: string | Uint8Array | null;
  /** False once the tier is known to have no result, so its pages stop saying they are being generated. */
  compressedPending: boolean;
  compressedLabel: string;
  compressedTitle: string;
  imagePages: number[];
  originalUrl: string;
  originalLabel: string;
  zoom: number;
}) {
  const t = useTranslation();
  const [ratios, setRatios] = useState<number[] | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const leftRef = useRef<HTMLDivElement | null>(null);
  const rightRef = useRef<HTMLDivElement | null>(null);
  const size = useElementSize(leftRef);
  const pageWidth = Math.max(120, Math.round((size.width - PANE_PADDING * 2) * props.zoom));
  const layout = useMemo(() => layoutPages(ratios ?? [], pageWidth), [pageWidth, ratios]);

  const syncFrom = useCallback((source: HTMLDivElement) => {
    const target = source === leftRef.current ? rightRef.current : leftRef.current;
    if (target && Math.abs(target.scrollTop - source.scrollTop) > 0.5) target.scrollTop = source.scrollTop;
    if (target && Math.abs(target.scrollLeft - source.scrollLeft) > 0.5) target.scrollLeft = source.scrollLeft;
    setScrollTop(source.scrollTop);
  }, []);

  useEffect(() => {
    if (rightRef.current && leftRef.current) rightRef.current.scrollTop = leftRef.current.scrollTop;
  }, [props.compressed]);

  const jump = (top: number) => {
    if (leftRef.current) leftRef.current.scrollTop = top - PANE_PADDING;
  };

  const paneProps = {
    boxes: layout.boxes,
    onScroll: syncFrom,
    pageWidth,
    scrollTop,
    total: layout.total,
    viewport: size.height,
    width: size.width
  };

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] overflow-hidden">
      <section className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--role-content-bg)]">
        <PaneLabel title={t('desktop.pdf.compress.originalPane')} value={props.originalLabel} />
        <PaneScroller {...paneProps} onDocumentLoad={(pdf) => void readPageRatios(pdf).then(setRatios)} pendingLabel="" scrollRef={leftRef} source={props.originalUrl} />
      </section>
      <section className="flex min-h-0 min-w-0 flex-col overflow-hidden border-l border-foreground/[0.10] bg-[var(--role-content-bg)]">
        <PaneLabel title={props.compressedTitle} value={props.compressedLabel} />
        <PaneScroller {...paneProps} source={props.compressed} pendingLabel={props.compressedPending ? t('desktop.pdf.compress.generating') : ''} scrollRef={rightRef} />
      </section>
      <section className="min-h-0 border-l border-foreground/[0.06] bg-[var(--role-content-bg)] pt-8">
        <ImageRuler boxes={layout.boxes} imagePages={props.imagePages} onJump={jump}
          scrollTop={scrollTop} total={layout.total} viewport={size.height} />
      </section>
    </div>
  );
}

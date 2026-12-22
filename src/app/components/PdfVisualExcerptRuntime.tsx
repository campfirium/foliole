import type { PDFPageProxy } from 'pdfjs-dist';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';

import { formatHighlightCardContent } from '../../../lib/core/annotations/textAnnotationContent';
import { buildCanonicalAssetMarkdownUrl } from '../../../lib/platform/assetMarkdownUrl';
import { getHighlightAnnotationPrefix } from '../../features/editor/model/highlightAnnotationPrefixSetting';
import type { CreateAnnotation } from '../../store/annotationAutosave';
import { useWorkspaceStore } from '../../store/workspaceStore';

import type { PdfHighlightLocator } from './pdfHighlightLocators';
import { rotatePdfNormalizedRect, unrotatePdfNormalizedRect, type PdfNormalizedRect } from './pdfVisualExcerptGeometry';
import type { PdfVisualExcerptInteractionMode } from './pdfVisualExcerptInteractionMode';
import { renderPdfVisualExcerpt } from './pdfVisualExcerptRenderer';

interface PdfVisualExcerptRequest {
  page: number;
  rect: PdfNormalizedRect;
}
export interface PdfVisualExcerptSelection {
  nodeId: string;
  page: number;
  x: number;
  y: number;
}

interface PdfVisualExcerptRuntimeValue {
  creating: boolean;
  error: PdfVisualExcerptRequest | null;
  imageLocators: PdfHighlightLocator[];
  interactionMode: PdfVisualExcerptInteractionMode;
  pending: PdfVisualExcerptRequest | null;
  rotation: number;
  selectedOutline: PdfVisualExcerptSelection | null;
  surfaceKey: string;
  clearOutlineSelection: () => void;
  createDisplayedRect: (page: number, rect: PdfNormalizedRect) => Promise<boolean>;
  deleteSelectedOutline: () => void;
  nodeId: string | null;
  openExcerpt: (nodeId: string) => void;
  prepareAnnotatedRect: (page: number, rect: PdfNormalizedRect) => CreateAnnotation;
  registerPage: (pageNumber: number, page: PDFPageProxy) => void;
  retry: () => Promise<boolean>;
  selectOutline: (selection: PdfVisualExcerptSelection) => void;
  toggleInteractionMode: () => void;
}

const PdfVisualExcerptRuntimeContext = createContext<PdfVisualExcerptRuntimeValue | null>(null);

function encodeBytes(bytes: Uint8Array) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

async function hashBytes(bytes: Uint8Array) {
  const copy = Uint8Array.from(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

async function renderExcerpt(page: PDFPageProxy, pageNumber: number, displayedRect: PdfNormalizedRect, rotation: number) {
  const sourceRect = unrotatePdfNormalizedRect(displayedRect, rotation);
  const bytes = await renderPdfVisualExcerpt(page, sourceRect);
  const attachmentId = await hashBytes(bytes);
  return {
    attachmentId,
    bytesBase64: encodeBytes(bytes),
    imageContent: `![Image excerpt](${buildCanonicalAssetMarkdownUrl(attachmentId, 'image/png')})`,
    locator: { page: pageNumber, x: sourceRect.x, y: sourceRect.y, rects: [sourceRect] }
  };
}

function usePdfExcerptCreation(props: { nodeId: string | null; rotation: number }, pagesRef: MutableRefObject<Map<number, PDFPageProxy>>) {
  const createExcerpt = useWorkspaceStore((state) => state.createPdfImageExcerpt);
  const creatingRef = useRef(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<PdfVisualExcerptRequest | null>(null);
  const [pending, setPending] = useState<PdfVisualExcerptRequest | null>(null);
  const createRequest = useCallback(
    async (request: PdfVisualExcerptRequest) => {
      if (!props.nodeId || creatingRef.current) return false;
      const page = pagesRef.current.get(request.page);
      if (!page) {
        setError(request);
        return false;
      }
      creatingRef.current = true;
      setCreating(true);
      setError(null);
      setPending(request);
      try {
        const excerpt = await renderExcerpt(page, request.page, request.rect, props.rotation);
        const created = await createExcerpt?.(props.nodeId, excerpt.locator, null, excerpt.attachmentId, excerpt.bytesBase64);
        if (!created) throw new Error('The image excerpt could not be saved.');
        setPending(null);
        return true;
      } catch {
        setError(request);
        return false;
      } finally {
        creatingRef.current = false;
        setCreating(false);
      }
    },
    [createExcerpt, pagesRef, props.nodeId, props.rotation]
  );
  const reset = useCallback(() => {
    setError(null);
    setPending(null);
  }, []);
  // The picture is taken when the note opens, so writing it does not depend on the page staying on screen.
  const prepareAnnotatedRect = useCallback((pageNumber: number, rect: PdfNormalizedRect): CreateAnnotation => {
    const { nodeId, rotation } = props;
    const page = pagesRef.current.get(pageNumber);
    if (!nodeId || !page) return () => null;
    let rendered: ReturnType<typeof renderExcerpt> | null = null;
    const render = () => {
      rendered ??= renderExcerpt(page, pageNumber, rect, rotation).catch((error: unknown) => {
        rendered = null;
        throw error;
      });
      return rendered;
    };
    void render().catch(() => undefined);
    return async (note) => {
      const excerpt = await render();
      const content = formatHighlightCardContent({ note, notePrefix: getHighlightAnnotationPrefix(), text: excerpt.imageContent });
      return await createExcerpt?.(nodeId, excerpt.locator, null, excerpt.attachmentId, excerpt.bytesBase64, content) ?? null;
    };
  }, [createExcerpt, pagesRef, props.nodeId, props.rotation]);
  return { createRequest, creating, error, pending, prepareAnnotatedRect, reset };
}

function useSelectedPdfOutline(deleteAnnotations: (nodeIds: string[]) => void, currentPage: number) {
  const [selected, setSelected] = useState<PdfVisualExcerptSelection | null>(null);
  useEffect(() => setSelected(null), [currentPage]);
  useEffect(() => {
    const clear = () => setSelected(null);
    window.addEventListener('blur', clear);
    return () => window.removeEventListener('blur', clear);
  }, []);
  useEffect(() => {
    if (!selected) return undefined;
    const clearFromOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-annotation-toolbar="true"]')) return;
      setSelected(null);
    };
    window.addEventListener('pointerdown', clearFromOutsidePointer, true);
    return () => window.removeEventListener('pointerdown', clearFromOutsidePointer, true);
  }, [selected]);
  useEffect(() => {
    if (!selected) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!['Backspace', 'Delete'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing || event.repeat) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      deleteAnnotations([selected.nodeId]);
      setSelected(null);
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [deleteAnnotations, selected]);
  return { selected, setSelected };
}

export function PdfVisualExcerptRuntimeProvider(props: { children: ReactNode; currentPage: number; locators: PdfHighlightLocator[]; nodeId: string | null; rotation: number; source: string }) {
  const deleteAnnotations = useWorkspaceStore((state) => state.deleteEditorAnnotationNodes);
  const openNode = useWorkspaceStore((state) => state.openNode);
  const pagesRef = useRef(new Map<number, PDFPageProxy>());
  const [interactionMode, setInteractionMode] = useState<PdfVisualExcerptInteractionMode>('ordinary');
  const creation = usePdfExcerptCreation(props, pagesRef);
  const selection = useSelectedPdfOutline(deleteAnnotations, props.currentPage);
  useEffect(() => {
    creation.reset();
    selection.setSelected(null);
    setInteractionMode('ordinary');
    pagesRef.current.clear();
  }, [creation.reset, props.nodeId, props.source, selection.setSelected]);

  // Every mounted PDF page reads this context, so the value must only change with the fields
  // below; the hook result objects themselves are rebuilt on every render.
  const { createRequest, creating, error, pending, prepareAnnotatedRect } = creation;
  const { selected, setSelected } = selection;
  const imageLocators = useMemo(
    () => props.locators.filter((locator) => locator.kind === 'image-excerpt'),
    [props.locators]
  );
  const value = useMemo<PdfVisualExcerptRuntimeValue>(
    () => ({
      clearOutlineSelection: () => setSelected(null),
      createDisplayedRect: (page, rect) => createRequest({ page, rect }),
      creating,
      error,
      deleteSelectedOutline: () => {
        if (!selected) return;
        deleteAnnotations([selected.nodeId]);
        setSelected(null);
      },
      imageLocators,
      interactionMode,
      nodeId: props.nodeId,
      openExcerpt: (nodeId) => {
        openNode(nodeId);
      },
      pending,
      prepareAnnotatedRect,
      registerPage: (pageNumber, page) => {
        pagesRef.current.set(pageNumber, page);
      },
      retry: () => (error ? createRequest(error) : Promise.resolve(false)),
      rotation: props.rotation,
      selectedOutline: selected,
      surfaceKey: `${props.nodeId ?? ''}:${props.source}:${props.currentPage}`,
      selectOutline: setSelected,
      toggleInteractionMode: () => setInteractionMode((mode) => (mode === 'ordinary' ? 'quick' : 'ordinary'))
    }),
    [
      createRequest, creating, deleteAnnotations, error, imageLocators, interactionMode, openNode, pending,
      prepareAnnotatedRect, props.currentPage, props.nodeId, props.rotation, props.source, selected, setSelected
    ]
  );
  return <PdfVisualExcerptRuntimeContext.Provider value={value}>{props.children}</PdfVisualExcerptRuntimeContext.Provider>;
}

export function usePdfVisualExcerptRuntime() {
  const value = useOptionalPdfVisualExcerptRuntime();
  if (!value) throw new Error('PDF visual excerpt runtime is unavailable.');
  return value;
}

export function useOptionalPdfVisualExcerptRuntime() {
  return useContext(PdfVisualExcerptRuntimeContext);
}

export function resolveDisplayedExcerptRect(rect: PdfNormalizedRect, rotation: number) {
  return rotatePdfNormalizedRect(rect, rotation);
}

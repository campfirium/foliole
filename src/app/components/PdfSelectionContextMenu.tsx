import { Highlighter, MessageSquare, SquaresSubtract } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';

import { formatHighlightCardContent } from '../../../lib/core/annotations/textAnnotationContent';
import { getHighlightAnnotationPrefix } from '../../features/editor/model/highlightAnnotationPrefixSetting';
import type { PdfSelectionLocator } from '../../features/nodes/model/nodeTypes';
import { cn } from '../../shared/lib/utils';
import { getStoredAppLocale } from '../../shared/localization/appLanguage';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { translate } from '../../shared/localization/translations';
import { appFloatingSurfaceClassName } from '../../shared/ui';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { normalizeContextMenuPosition } from '../contextCommands';
import { startedAnnotationNoteProps } from '../hooks/startedAnnotationNote';

import { AnnotationNotePanel } from './AnnotationNotePanel';
import { AnnotationToolbarButton } from './AnnotationToolbarButton';
import {
  resolveContextMenuSelection,
  resolvePdfSelectionSnapshot,
  useTrackPdfSelection,
  type PdfSelectionSnapshot
} from './pdfSelectionRuntime';
import { setPdfVisualSelectionKind, type PdfSelectionAnnotationKind } from './pdfSurfaceRegistration';
import { useAnnotationNote } from './useAnnotationNote';
import { usePdfSelectionToolbar } from './usePdfSelectionToolbar';

type PdfSelection = Pick<PdfSelectionSnapshot, 'locator' | 'selectionText'>;
type PdfSelectionMenu = PdfSelection & { left: number; noteOpen: boolean; top: number };

function usePdfSelectionDocumentReset(nodeId: string | null, reset: () => void) {
  const currentReset = useRef(reset);
  currentReset.current = reset;
  useEffect(() => {
    currentReset.current();
    window.getSelection()?.removeAllRanges();
    return () => { window.getSelection()?.removeAllRanges(); };
  }, [nodeId]);
}

function usePdfSelectionNote(nodeId: string | null, menu: PdfSelectionMenu | null) {
  const createHighlight = useWorkspaceStore((state) => state.createHighlightNodeFromSelection);
  return useAnnotationNote({
    initialOpen: menu?.noteOpen ?? false,
    onCreateNote: (text) => {
      if (!nodeId || !menu) return null;
      const id = `pdf-${crypto.randomUUID()}`;
      const content = formatHighlightCardContent({ note: text, notePrefix: getHighlightAnnotationPrefix(), text: menu.selectionText });
      return createHighlight(nodeId, content, id, { id, kind: 'highlight', locator: menu.locator });
    },
    parentNodeId: nodeId,
    subject: menu
  });
}

function usePdfSelectionMenuState(nodeId: string | null) {
  const [selectionMenuState, setSelectionMenuState] = useState<PdfSelectionMenu | null>(null);
  const [liveSelectionOverlayLocator, setSelectionOverlayLocator] = useState<PdfSelectionLocator | undefined>(undefined);
  const selectionOverlayLocator = liveSelectionOverlayLocator ?? selectionMenuState?.locator;
  const surfaceRef = useRef<HTMLElement | null>(null);
  const preservedSelectionRef = useRef<PdfSelectionSnapshot | null>(null);
  usePdfSelectionDocumentReset(nodeId, () => {
    preservedSelectionRef.current = null;
    setSelectionMenuState(null);
    setSelectionOverlayLocator(undefined);
  });
  const note = usePdfSelectionNote(nodeId, selectionMenuState);
  const closeSelectionMenu = () => {
    if (note.started) {
      window.getSelection()?.removeAllRanges();
      preservedSelectionRef.current = null;
    }
    setSelectionMenuState(null);
    setSelectionOverlayLocator(resolvePdfSelectionSnapshot(surfaceRef.current)?.locator);
  };
  const openSelectionToolbar = (
    selection: PdfSelection,
    position: { left: number; top: number },
    noteOpen = false
  ) => {
    setSelectionMenuState({ ...position, noteOpen, locator: selection.locator, selectionText: selection.selectionText });
    setSelectionOverlayLocator(selection.locator);
  };
  useTrackPdfSelection(surfaceRef, preservedSelectionRef, setSelectionOverlayLocator);
  usePdfSelectionToolbar({ noteOpen: note.isOpen, onClose: closeSelectionMenu, onOpen: openSelectionToolbar, surfaceRef });
  const handleContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    const fallbackSelection = resolveContextMenuSelection(surfaceRef.current, preservedSelectionRef.current);
    if (!fallbackSelection?.selectionText) {
      setSelectionMenuState(null);
      setSelectionOverlayLocator(undefined);
      return;
    }
    event.preventDefault();
    const position = normalizeContextMenuPosition(event.clientX, event.clientY);
    openSelectionToolbar(fallbackSelection, position);
  };
  return {
    note,
    closeSelectionMenu,
    handleContextMenu,
    openSelectionToolbar,
    preservedSelectionRef,
    selectionMenuState,
    selectionOverlayLocator,
    surfaceRef
  };
}

function usePdfSelectionAnnotationActions(args: { menu: ReturnType<typeof usePdfSelectionMenuState>; nodeId: string | null; onCreateHighlightFromSelection: ((selectionText: string, locator: PdfSelectionLocator) => boolean | Promise<boolean>) | undefined }) {
  const createCloze = useWorkspaceStore((state) => state.createQANodeFromSelection);
  const { menu } = args;
  const savingRef = useRef(false);
  const finishCreation = (created: boolean) => {
    if (created) {
      window.getSelection()?.removeAllRanges();
      menu.preservedSelectionRef.current = null;
      menu.closeSelectionMenu();
    } else showAppRuntimeNotice(translate(getStoredAppLocale(), 'desktop.annotation.saveFailed'));
  };
  const createAnnotation = async (kind: 'cloze' | 'highlight', nodeId: string, selection: PdfSelection) => {
    if (kind === 'highlight') return await args.onCreateHighlightFromSelection?.(selection.selectionText, selection.locator) ?? false;
    const id = `pdf-${crypto.randomUUID()}`;
    return Boolean(await createCloze(nodeId, '[...]', selection.selectionText, id, { id, kind, locator: selection.locator }));
  };
  const applySelectionAnnotation = async (kind: 'cloze' | 'highlight') => {
    // The note being written already made the highlight.
    if (kind === 'highlight' && menu.note.started) {
      menu.closeSelectionMenu();
      return true;
    }
    const selection = menu.selectionMenuState ?? resolveContextMenuSelection(menu.surfaceRef.current, menu.preservedSelectionRef.current);
    if (!selection?.selectionText || !args.nodeId || savingRef.current) return false;
    savingRef.current = true;
    try {
      finishCreation(await createAnnotation(kind, args.nodeId, selection).catch(() => false));
      return true;
    } finally {
      savingRef.current = false;
    }
  };
  const requestAnnotation = (kind: PdfSelectionAnnotationKind) => {
    if (menu.note.started) {
      if (kind !== 'note') void applySelectionAnnotation(kind);
      return true;
    }
    const selection = resolvePdfSelectionSnapshot(menu.surfaceRef.current) ?? menu.selectionMenuState;
    if (selection) {
      menu.openSelectionToolbar(selection, normalizeContextMenuPosition(window.innerWidth / 2, window.innerHeight / 3), kind === 'note');
      if (kind !== 'note') void applySelectionAnnotation(kind);
      return true;
    }
    setPdfVisualSelectionKind(kind);
    return true;
  };
  return { applySelectionAnnotation, requestAnnotation };
}

export function usePdfSelectionContextMenu(args: { nodeId: string | null; onCreateHighlightFromSelection: ((selectionText: string, locator: PdfSelectionLocator) => boolean | Promise<boolean>) | undefined }) {
  const menu = usePdfSelectionMenuState(args.nodeId);
  const annotations = usePdfSelectionAnnotationActions({ ...args, menu });

  return {
    ...menu,
    handleCreateCloze: () => annotations.applySelectionAnnotation('cloze'),
    handleCreateHighlight: () => annotations.applySelectionAnnotation('highlight'),
    requestAnnotation: annotations.requestAnnotation
  };
}

export function PdfSelectionContextMenu({
  onCreateHighlight,
  onCreateCloze,
  onClose,
  note,
  state
}: {
  onCreateHighlight: () => void;
  onCreateCloze: () => void;
  onClose: () => void;
  note: ReturnType<typeof useAnnotationNote>;
  state: { left: number; top: number } | null;
}) {
  const t = useTranslation();
  if (!state) {
    return null;
  }

  return createPortal(
    <>
      <div className="fixed z-floating" data-annotation-toolbar="true" {...startedAnnotationNoteProps(note.started)} onContextMenu={(event) => event.preventDefault()} onPointerDown={(event) => event.stopPropagation()} style={{ left: state.left, top: state.top }}>
        <div className={cn(appFloatingSurfaceClassName('popover'), 'flex items-center gap-1 px-1.5 py-1')} role="toolbar" style={{ opacity: 'var(--app-selection-toolbar-opacity)' }}>
          <AnnotationToolbarButton label={t('desktop.pdf.selection.highlight')} onClick={onCreateHighlight}>
            <Highlighter aria-hidden="true" size={19} strokeWidth={2} />
          </AnnotationToolbarButton>
          <AnnotationToolbarButton label={t('desktop.command.annotateSelection')} onClick={note.open}>
            <MessageSquare aria-hidden="true" size={19} strokeWidth={2} />
          </AnnotationToolbarButton>
          <AnnotationToolbarButton label={t('desktop.command.clozeSelection')} onClick={onCreateCloze}>
            <SquaresSubtract aria-hidden="true" size={19} strokeWidth={2} />
          </AnnotationToolbarButton>
        </div>
      </div>
      {note.isOpen ? (
        <AnnotationNotePanel
          draft={note.draft}
          left={state.left}
          onChange={note.change}
          onClose={note.started ? onClose : note.close}
          top={state.top + 42}
        />
      ) : null}
    </>,
    document.body
  );
}

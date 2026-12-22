import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

import { formatHighlightCardContent } from '../../../lib/core/annotations/textAnnotationContent';
import { buildCanonicalAssetMarkdownUrl } from '../../../lib/platform/assetMarkdownUrl';
import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import { getHighlightAnnotationPrefix } from '../../features/editor/model/highlightAnnotationPrefixSetting';
import {
  cancelImageExcerptRegionSelection,
  IMAGE_EXCERPT_REGION_SELECTED_EVENT,
  type ImageExcerptRegionSelection
} from '../../features/editor/model/imageExcerptRegionSelection';
import { UNPLACED_ANNOTATION, type CreateAnnotation } from '../../store/annotationAutosave';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { AnnotationNotePanel } from './AnnotationNotePanel';
import { encodeImageExcerptBytes, hashImageExcerptBytes, renderImageExcerptCrop } from './imageExcerptCrop';
import { useAnnotationNote } from './useAnnotationNote';
import { useOutsidePointerDismissal } from './useOutsidePointerDismissal';

type PendingSelection = ImageExcerptRegionSelection & { originalText: string };
type CreateExcerpt = NonNullable<ReturnType<typeof useWorkspaceStore.getState>['createPdfImageExcerpt']>;

function resolvePanelPosition(selection: ImageExcerptRegionSelection) {
  return {
    left: Math.max(8, Math.min(selection.left - 120, window.innerWidth - 248)),
    top: Math.max(8, Math.min(selection.top + 8, window.innerHeight - 168))
  };
}

function usePendingImageExcerptSelection(props: {
  activeNodeId: string | null;
  editor: EditorAdapter | null;
  editorNodeId: string | null;
}) {
  const [pending, setPending] = useState<PendingSelection | null>(null);
  useEffect(() => {
    const onSelected = (event: Event) => {
      const selection = (event as CustomEvent<ImageExcerptRegionSelection>).detail;
      if (!props.activeNodeId || props.editorNodeId !== props.activeNodeId || !props.editor) return;
      const originalText = props.editor.getContent().slice(selection.imageRange.from, selection.imageRange.to);
      if (originalText.includes(`asset://${selection.attachmentId}`)) {
        setPending({ ...selection, originalText });
      }
    };
    window.addEventListener(IMAGE_EXCERPT_REGION_SELECTED_EVENT, onSelected);
    return () => window.removeEventListener(IMAGE_EXCERPT_REGION_SELECTED_EVENT, onSelected);
  }, [props.activeNodeId, props.editor, props.editorNodeId]);
  return { pending, setPending };
}

/** The picture and its place are taken when the note opens; the note then saves on its own. */
function prepareAnnotatedImageExcerpt(args: {
  createExcerpt: CreateExcerpt | undefined;
  editor: EditorAdapter;
  parentNodeId: string;
  pending: PendingSelection;
}): CreateAnnotation {
  const { createExcerpt, editor, parentNodeId, pending } = args;
  const render = async () => {
    const bytes = await renderImageExcerptCrop(pending.image, pending.rect);
    return { attachmentId: await hashImageExcerptBytes(bytes), bytesBase64: encodeImageExcerptBytes(bytes) };
  };
  let rendered: ReturnType<typeof render> | null = null;
  const renderOnce = () => {
    rendered ??= render().catch((error: unknown) => {
      rendered = null;
      throw error;
    });
    return rendered;
  };
  void renderOnce().catch(() => undefined);
  let imageRange: PendingSelection['imageRange'] | null = null;
  return async (note) => {
    // Resolved on the first save only: later tries can run after another document took the editor.
    imageRange ??= findImageRange(editor.getContent(), pending);
    if (!imageRange) return UNPLACED_ANNOTATION;
    const { attachmentId, bytesBase64 } = await renderOnce();
    const content = formatHighlightCardContent({
      note,
      notePrefix: getHighlightAnnotationPrefix(),
      text: `![Image excerpt](${buildCanonicalAssetMarkdownUrl(attachmentId, 'image/png')})`
    });
    return await createExcerpt?.(
      parentNodeId,
      { ...imageRange, originalText: pending.originalText },
      [{ attachmentId: pending.attachmentId, regions: [{ id: `region-${crypto.randomUUID()}`, ...pending.rect }] }],
      attachmentId,
      bytesBase64,
      content
    ) ?? null;
  };
}

function findImageRange(content: string, pending: PendingSelection) {
  const { from, to } = pending.imageRange;
  if (content.slice(from, to) === pending.originalText) return pending.imageRange;
  const moved = content.indexOf(pending.originalText);
  if (moved < 0 || content.indexOf(pending.originalText, moved + 1) >= 0) return null;
  return { from: moved, to: moved + pending.originalText.length };
}

function usePreviewAnnotationDismissal(previewSignal: AbortSignal | undefined, setPending: (value: null) => void) {
  useEffect(() => {
    if (!previewSignal) return;
    const dismiss = () => setPending(null);
    if (previewSignal.aborted) dismiss();
    else previewSignal.addEventListener('abort', dismiss, { once: true });
    return () => previewSignal.removeEventListener('abort', dismiss);
  }, [previewSignal, setPending]);
}

export function ImageExcerptAnnotationCreation(props: {
  activeNodeId: string | null;
  editor: EditorAdapter | null;
  editorNodeId: string | null;
}) {
  const { pending, setPending } = usePendingImageExcerptSelection(props);
  useEffect(() => {
    setPending(null);
    cancelImageExcerptRegionSelection();
  }, [props.activeNodeId, props.editorNodeId, setPending]);
  const previewSignal = pending?.target?.signal;
  usePreviewAnnotationDismissal(previewSignal, setPending);
  if (!pending || !props.activeNodeId || !props.editor || previewSignal?.aborted) return null;
  const close = () => {
    setPending(null);
    cancelImageExcerptRegionSelection();
  };
  const panel = <ImageExcerptNotePanel editor={props.editor} onClose={close} parentNodeId={props.activeNodeId} pending={pending} />;
  return pending.target ? createPortal(panel, pending.target.host) : panel;
}

function ImageExcerptNotePanel(props: { editor: EditorAdapter; onClose: () => void; parentNodeId: string; pending: PendingSelection }) {
  const { editor, onClose, parentNodeId, pending } = props;
  const createExcerpt = useWorkspaceStore((state) => state.createPdfImageExcerpt);
  const createNote = useMemo(
    () => prepareAnnotatedImageExcerpt({ createExcerpt, editor, parentNodeId, pending }),
    [createExcerpt, editor, parentNodeId, pending]
  );
  const note = useAnnotationNote({ initialOpen: true, onCreateNote: createNote, parentNodeId, subject: pending });
  useOutsidePointerDismissal(onClose);
  const position = resolvePanelPosition(pending);
  return <AnnotationNotePanel draft={note.draft} left={position.left} onChange={note.change} onClose={onClose} top={position.top} />;
}

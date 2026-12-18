import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

import type { FolderListField, FolderListViewLine, FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import { folderListImageLine, withImageOnOwnLine } from '../../features/nodes/model/folderListViewEdits';

import {
  createFieldChip,
  fillTemplate,
  insertFieldChip,
  readTemplate,
  type FolderListTemplateLabels
} from './folderListTemplateDom';

function createImageBlock() {
  const block = document.createElement('span');
  block.contentEditable = 'false';
  block.draggable = true;
  block.dataset.field = 'image';
  block.className = 'block';
  return block;
}

/** Remembers the caret, because opening the field menu takes focus out of the template. */
function useTemplateCaret(rootRef: RefObject<HTMLDivElement | null>, imageBlock: HTMLElement) {
  const caret = useRef<Range | null>(null);
  useEffect(() => {
    const remember = () => {
      const selection = window.getSelection();
      const anchor = selection?.anchorNode;
      if (!selection?.rangeCount || !anchor || !rootRef.current?.contains(anchor) || imageBlock.contains(anchor)) return;
      caret.current = selection.getRangeAt(0).cloneRange();
    };
    document.addEventListener('selectionchange', remember);
    return () => document.removeEventListener('selectionchange', remember);
  }, [imageBlock, rootRef]);
  return caret;
}

/**
 * Keeps the typed template and the view's lines in step. The browser owns the text while someone types; it is only
 * drawn again when the lines changed elsewhere.
 */
export function useFolderListTemplate(
  look: FolderListViewLook, onChange: (patch: Partial<FolderListViewLook>) => void, labels: FolderListTemplateLabels
) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [imageBlock] = useState(createImageBlock);
  const shown = useRef<{ layout: string; lines: readonly FolderListViewLine[] } | null>(null);
  const caret = useTemplateCaret(rootRef, imageBlock);
  const { layout, lines } = look;

  useLayoutEffect(() => {
    if (!rootRef.current || (shown.current?.lines === lines && shown.current.layout === layout)) return;
    fillTemplate(rootRef.current, lines, labels, layout === 'cards' ? imageBlock : null);
    shown.current = { layout, lines };
    caret.current = null;
  });

  const commit = () => {
    if (!rootRef.current) return;
    const typed = readTemplate(rootRef.current);
    const next = withImageOnOwnLine(typed, folderListImageLine(lines));
    // In a list the image is not part of the typed text, so adding its line back does not change what is on screen.
    if (next === typed || layout === 'list') shown.current = { layout, lines: next };
    onChange({ lines: next });
  };
  const insert = (field: FolderListField) => {
    if (!rootRef.current) return;
    insertFieldChip(rootRef.current, createFieldChip(field, labels), caret.current);
    commit();
  };
  return { commit, imageBlock, insert, rootRef };
}

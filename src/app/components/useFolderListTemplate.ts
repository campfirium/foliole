import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

import type { FolderListField, FolderListViewLine, FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import {
  folderListImageLine,
  patchFolderListLines,
  withFolderListField,
  withImageOnOwnLine
} from '../../features/nodes/model/folderListViewEdits';

import { createFieldHost, fillTemplate, insertFieldHost, readTemplate } from './folderListTemplateDom';

/** Remembers the caret in the contentEditable template, because opening "+ Field" steals focus. */
function useTemplateCaret(rootRef: RefObject<HTMLDivElement | null>) {
  const caret = useRef<Range | null>(null);
  useEffect(() => {
    const remember = () => {
      const selection = window.getSelection();
      const anchor = selection?.anchorNode;
      if (!selection?.rangeCount || !anchor || !rootRef.current?.contains(anchor)) return;
      if (anchor instanceof Element && anchor.closest('[data-field]')) return;
      if (anchor.parentElement?.closest('[data-field]')) return;
      caret.current = selection.getRangeAt(0).cloneRange();
    };
    document.addEventListener('selectionchange', remember);
    return () => document.removeEventListener('selectionchange', remember);
  }, [rootRef]);
  return caret;
}

/**
 * Keeps the directly editable text template in sync with `look.lines`.
 * The browser owns the text while someone types; React portals each atomic field chip into its stable DOM host.
 */
export function useFolderListTemplate(
  look: FolderListViewLook,
  onChange: (patch: Partial<FolderListViewLook>) => void
) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const hostsRef = useRef<Map<FolderListField, HTMLSpanElement>>(new Map());
  const shown = useRef<{ layout: string; lines: readonly FolderListViewLine[] } | null>(null);
  const caret = useTemplateCaret(rootRef);
  const { layout, lines } = look;

  const getHost = (field: FolderListField) => {
    let host = hostsRef.current.get(field);
    if (!host) {
      host = createFieldHost(field, field === 'image');
      hostsRef.current.set(field, host);
    }
    return host;
  };

  useLayoutEffect(() => {
    if (!rootRef.current || (shown.current?.lines === lines && shown.current.layout === layout)) return;
    fillTemplate(rootRef.current, lines, getHost, layout === 'cards');
    shown.current = { layout, lines };
    caret.current = null;
  });

  const commit = () => {
    if (!rootRef.current) return;
    const typed = readTemplate(rootRef.current, lines);
    const next = layout === 'list' && look.imageShown ? withImageOnOwnLine(typed, folderListImageLine(lines)) : typed;
    if (next === typed || layout === 'list') shown.current = { layout, lines: next };
    onChange(patchFolderListLines(next));
  };

  const insert = (field: FolderListField) => {
    if (field === 'image' && layout === 'list') {
      onChange(patchFolderListLines(withFolderListField(lines, 'image')));
      return;
    }
    if (!rootRef.current) return;
    insertFieldHost(rootRef.current, getHost(field), caret.current, field === 'image');
    commit();
  };

  return { commit, getHost, insert, rootRef };
}

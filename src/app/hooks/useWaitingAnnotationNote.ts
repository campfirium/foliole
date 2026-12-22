import { useEffect, useRef } from 'react';

import { readAnnotationNoteDraft } from './annotationNoteDrafts';
import type { EditorContextMenuState } from './useEditorContextCommandHelpers';

const waitingMenus = new Map<string, EditorContextMenuState>();

export function getAnnotationNoteSubject(menu: { existingHighlight?: object | null; payload?: object | null } | null) {
  return menu?.payload ?? menu?.existingHighlight ?? null;
}

function takeWaitingMenu(place: string | null) {
  const menu = place === null ? undefined : waitingMenus.get(place);
  if (!menu) return null;
  waitingMenus.delete(place!);
  return readAnnotationNoteDraft(getAnnotationNoteSubject(menu)) === null ? null : menu;
}

function keepWaitingMenu(place: string | null, menu: EditorContextMenuState | null) {
  if (place === null || !menu || readAnnotationNoteDraft(getAnnotationNoteSubject(menu)) === null) return false;
  waitingMenus.set(place, menu);
  return true;
}

/** A note being written belongs to its document: it is put away when the document is left and reopened on return. */
export function useWaitingAnnotationNote(args: {
  contextMenu: EditorContextMenuState | null;
  /** The document being shown, distinct per surface that can show it. */
  place: string | null;
  setContextMenu: (menu: EditorContextMenuState | null) => void;
}) {
  const { contextMenu, place, setContextMenu } = args;
  const shown = useRef<{ menu: EditorContextMenuState | null; place: string | null }>({ menu: null, place });
  useEffect(() => {
    const previous = shown.current;
    let next = contextMenu;
    if (previous.menu && (previous.menu !== contextMenu || previous.place !== place)) {
      const kept = keepWaitingMenu(previous.place, previous.menu);
      if (kept && previous.menu === contextMenu) next = null;
    }
    next ??= takeWaitingMenu(place);
    shown.current = { menu: next, place };
    if (next !== contextMenu) setContextMenu(next);
  }, [contextMenu, place, setContextMenu]);
  useEffect(() => () => { keepWaitingMenu(shown.current.place, shown.current.menu); }, []);
}

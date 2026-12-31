import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';

import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';

import { countAfterCaret, isStructureSwitchKey, moveStructureCaretToText } from './structureTabSwitch';
import { writeStructureTitle } from './structureViewEdits';
import { useStructureDraft } from './useStructureDraft';

/** Offset of the pointer in a title, so the caret lands where it was clicked. */
export function readTitleCaret(title: HTMLElement, x: number, y: number) {
  const caret = document.caretPositionFromPoint?.(x, y);
  return caret && title.contains(caret.offsetNode) ? caret.offset : title.textContent.length;
}

/** The chapter title edited where it stands. Left empty, it keeps the title it had. */
export function StructureTitleInput({ caret, connection, id, title }: {
  caret: number; connection: EditorAdapterConnection; id: string; title: string;
}) {
  const t = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const finish = useStructureDraft(input, {
    save: () => {
      const next = input.current?.value.trim() ?? '';
      return !next || next === title || writeStructureTitle(connection, id, next);
    }
  });
  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.setSelectionRange(caret, caret);
  }, [caret]);
  const press = (event: KeyboardEvent<HTMLInputElement>) => {
    if (isStructureSwitchKey(event.nativeEvent)) {
      event.preventDefault();
      const { selectionEnd, value } = event.currentTarget;
      moveStructureCaretToText(connection, value.trim() ? countAfterCaret(value, selectionEnd ?? value.length) : 0);
      return;
    }
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    finish();
  };
  return (
    <input
      aria-label={t('desktop.structureView.editTitle')}
      data-note-editing="false"
      defaultValue={title}
      onKeyDown={press}
      ref={input}
      spellCheck={false}
    />
  );
}

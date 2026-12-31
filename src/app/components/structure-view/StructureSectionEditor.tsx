import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';

import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { createSectionTextEditor, type SectionTextEditor, type TextPoint } from '../../../features/editor/adapters/sectionTextEditor';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';

import { placeStructureSectionEditor } from './structureSectionEditorPlace';
import { countAfterCaret, isStructureSwitchKey, moveStructureCaretToText } from './structureTabSwitch';
import { readStructureDraft, writeStructureDraft } from './structureViewEdits';
import { STRUCTURE_LINES_ALL } from './structureViewLayout';
import { useStructureViewStore } from './structureViewStore';
import { useStructureDraft } from './useStructureDraft';

/** Where opening text gets a title. Enter goes on to the text. */
function StructureNewTitle({ field, onLeave }: { field: RefObject<HTMLTextAreaElement | null>; onLeave: () => void }) {
  const t = useTranslation();
  const press = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    onLeave();
  };
  return (
    <textarea
      aria-label={t('desktop.structureView.editTitle')}
      className="structure-editor-title app-focus-caret"
      onKeyDown={press}
      placeholder={t('desktop.structureView.titlePlaceholder')}
      ref={field}
      rows={1}
      spellCheck={false}
    />
  );
}

/** A new title goes in front of the text with a blank line between them. */
function countAfter(editor: SectionTextEditor | null, title: HTMLTextAreaElement | null, hasTitle: boolean) {
  const text = editor?.getText() ?? '';
  if (!title || document.activeElement !== title) return countAfterCaret(text, editor?.getCaret() ?? 0);
  const body = text.trim().length;
  return hasTitle ? countAfterCaret(title.value, title.selectionEnd) + (body && body + 2) : body;
}

/** Lists indent first. With no text beside the board, Tab stays here instead of ending the edit on some button. */
function pressSwitchKey(event: KeyboardEvent, run: () => void) {
  if (!isStructureSwitchKey(event.nativeEvent)) return;
  event.preventDefault();
  run();
}

/** Edits one section over its card, so nothing else on the board moves while typing. */
export function StructureSectionEditor({ caret, connection, id, inTitle = false, isIntro, width }: {
  caret?: TextPoint | number | undefined; connection: EditorAdapterConnection; id: string; inTitle?: boolean | undefined; isIntro: boolean; width: number;
}) {
  const t = useTranslation();
  const surface = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const newTitle = useRef<HTMLTextAreaElement>(null);
  const editor = useRef<SectionTextEditor | null>(null);
  const isCaretPlaced = useRef(false);
  const [draft] = useState(() => readStructureDraft(connection, id, isIntro));
  const isFullText = useStructureViewStore(state => state.lines === STRUCTURE_LINES_ALL);
  const hasTitleLine = useStructureViewStore(state => isIntro && state.lines !== 0);
  const label = t('desktop.structureView.editSection');
  const readTitle = () => {
    const title = newTitle.current?.value.replace(/\s+/g, ' ').trim();
    return title && draft ? draft.titlePrefix + title : '';
  };
  useStructureDraft(surface, {
    isComposing: () => editor.current?.isComposing() ?? false,
    save: () => {
      const text = editor.current?.getText();
      const title = readTitle();
      if (!draft || text === undefined || (text === draft.text && !title)) return true;
      return writeStructureDraft(connection, id, { heading: draft.heading, text, title });
    }
  });

  useLayoutEffect(() => {
    if (!host.current || !draft) return undefined;
    const { nodeId } = useStructureViewStore.getState();
    editor.current = createSectionTextEditor(host.current, { label, nodeId, text: draft.text });
    isCaretPlaced.current = false;
    if (inTitle) newTitle.current?.focus({ preventScroll: true });
    return () => {
      editor.current?.destroy();
      editor.current = null;
    };
  }, [draft, inTitle, label]);
  useLayoutEffect(() => {
    if (surface.current) placeStructureSectionEditor(surface.current, id, () => {
      if (caret !== undefined && !inTitle && !isCaretPlaced.current) editor.current?.placeCaret(caret);
      isCaretPlaced.current = true;
    });
  }, [caret, id, inTitle, width]);

  const switchToText = (event: KeyboardEvent<HTMLDivElement>) => pressSwitchKey(event, () => {
    if (moveStructureCaretToText(connection, countAfter(editor.current, newTitle.current, Boolean(readTitle())))) return;
    if (event.shiftKey) newTitle.current?.focus();
    else editor.current?.focus();
  });

  return (
    <div className="structure-editor" data-full-text={isFullText || undefined} data-note-editing="false" onKeyDown={switchToText} ref={surface}>
      {hasTitleLine ? <StructureNewTitle field={newTitle} onLeave={() => editor.current?.focus()} /> : null}
      <div className="structure-editor-text" ref={host} />
    </div>
  );
}

import { flushSync } from 'react-dom';

import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { findSectionAt, findSectionIndex, readSectionBody, readSectionDraft, type StructureOutline, type StructureSection } from '../../../features/structure-view/model/structureSections';

import { commitStructureDraft } from './structureDraft';
import { readCurrentStructure } from './structureViewEditor';
import { fitStructureLayout } from './structureViewLayout';
import { pickStructureSection, setStructureEditing, toggleStructureFold, useStructureViewStore, type StructureEditing } from './structureViewStore';

/** Tab goes between the board and the text beside it; other keys held with it mean something else. */
export function isStructureSwitchKey(event: Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'defaultPrevented' | 'isComposing' | 'key' | 'metaKey'>) {
  return event.key === 'Tab' && !event.defaultPrevented && !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey;
}

function isTextShown() {
  const { layout, windowWidth } = useStructureViewStore.getState();
  return fitStructureLayout(layout, windowWidth).text;
}

/** How far a caret is from the end of what is being edited. Trailing space is dropped when the edit is saved. */
export function countAfterCaret(text: string, caret: number) {
  return Math.max(0, text.trimEnd().length - caret);
}

/**
 * Saves the open edit and goes on at the same words in the text. `after` counts what follows the caret in that edit:
 * saving can change what stands before it, but never the distance to the end of the document.
 */
export function moveStructureCaretToText(connection: EditorAdapterConnection, after: number) {
  const adapter = connection.current;
  const { editing } = useStructureViewStore.getState();
  if (!adapter || !editing || !isTextShown()) return false;
  const outline = readCurrentStructure(adapter);
  const section = outline?.sections[findSectionIndex(outline, editing.id)];
  if (!outline || !section) return false;
  const end = editing.kind === 'title' ? section.titleTo : section.from + outline.content.slice(section.from, section.coreTo).trimEnd().length;
  const fromEnd = outline.content.length - end + after;
  commitStructureDraft();
  // An edit that could not be saved stays open, with the caret in it.
  if (useStructureViewStore.getState().editing) return true;
  const position = Math.max(0, adapter.getContent().length - fromEnd);
  const caret = { from: position, to: position };
  adapter.setSelection(caret);
  adapter.revealSelectionNearest?.(caret);
  adapter.focus();
  return true;
}

function findEditingAt(outline: StructureOutline, section: StructureSection, position: number): StructureEditing | null {
  const { id, rank } = section;
  const isOpening = rank === 'chapter' || rank === 'lead' || rank === 'title';
  if (rank === 'chapter' && (position <= section.headingTo || !readSectionBody(outline, section))) {
    return { caret: Math.max(0, Math.min(position, section.titleTo) - section.titleFrom), id, kind: 'title' };
  }
  if (isOpening && !readSectionBody(outline, section)) return null;
  const text = readSectionDraft(outline, id, isOpening)?.text ?? '';
  const caret = Math.max(0, Math.min(text.length, position - (section.coreTo - text.length)));
  return { caret, id, kind: isOpening ? 'intro' : 'text' };
}

function unfoldChapterOf(outline: StructureOutline, section: StructureSection) {
  const chapter = outline.sections.slice(0, outline.sections.indexOf(section) + 1).findLast(candidate => candidate.rank === 'chapter');
  // The card has to be on the board before an editor can be put over it.
  if (chapter && useStructureViewStore.getState().foldedIds.has(chapter.id)) flushSync(() => toggleStructureFold(chapter.id));
}

/** Opens the section at the caret on the board, at the same words. The text itself does not move. */
export function moveStructureCaretToBoard(connection: EditorAdapterConnection) {
  const adapter = connection.current;
  const outline = adapter && readCurrentStructure(adapter);
  if (!adapter || !outline) return;
  const position = adapter.getSelection().to;
  const section = findSectionAt(outline, position);
  const editing = section && findEditingAt(outline, section, position);
  if (!section || !editing) return;
  if (editing.kind !== 'title') unfoldChapterOf(outline, section);
  pickStructureSection(section.id);
  setStructureEditing(editing);
}

/** Only the text itself: a table cell or a field inside it keeps its own Tab. */
export function listenForStructureSwitch(connection: EditorAdapterConnection) {
  const press = (event: KeyboardEvent) => {
    const { target } = event;
    if (!isStructureSwitchKey(event) || !(target instanceof HTMLElement)) return;
    if (!target.matches('[data-workspace-document-focus-target] .cm-content')) return;
    event.preventDefault();
    moveStructureCaretToBoard(connection);
  };
  document.addEventListener('keydown', press);
  return () => document.removeEventListener('keydown', press);
}

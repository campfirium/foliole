import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { findSectionAt, readSectionBody, readStructureOutline, type StructureOutline } from '../../../features/structure-view/model/structureSections';

import { pickStructureSection, setCurrentStructureSection, setStructureOutline, useStructureViewStore } from './structureViewStore';

/** Where a section's heading lands in the text column when it is opened from the board. */
const REVEAL_RATIO = 0.04;

/** Sections of the text as it is now. A section picked from the board is looked up here again before anything uses it. */
export function readCurrentStructure(adapter: EditorAdapter): StructureOutline | null {
  if (!adapter.outline) return null;
  adapter.flushContentChanges?.();
  adapter.outline.settle();
  return readStructureOutline(adapter.getContent(), adapter.outline.getSnapshot().items);
}

export function followEditorStructure(adapter: EditorAdapter) {
  const source = adapter.outline;
  if (!source) return () => undefined;
  const readOutline = () => {
    const outline = readStructureOutline(adapter.getContent(), source.getSnapshot().items);
    const { currentId } = useStructureViewStore.getState();
    setStructureOutline(outline);
    if (currentId !== null && !outline.sections.some(section => section.id === currentId)) setCurrentStructureSection(null);
  };
  readOutline();
  return source.subscribe(readOutline);
}

/** The article's own title has nothing to work on unless some text sits right below it. */
export function followEditorCaret(connection: EditorAdapterConnection) {
  const adapter = connection.current;
  const { outline } = useStructureViewStore.getState();
  if (!adapter || !outline) return;
  const section = findSectionAt(outline, adapter.getSelection().from);
  const isBareTitle = section?.rank === 'title' && !readSectionBody(outline, section);
  setCurrentStructureSection(section && !isBareTitle ? section.id : null);
}

/** Puts the caret on a section's heading and brings it to the top of the text column. */
export function revealStructureSection(connection: EditorAdapterConnection, id: string) {
  const adapter = connection.current;
  const section = adapter && readCurrentStructure(adapter)?.sections.find(candidate => candidate.id === id);
  if (!section) return false;
  const caret = { from: section.titleTo, to: section.titleTo };
  pickStructureSection(id);
  adapter.setSelection(caret);
  adapter.revealSelectionAtViewportRatio?.(caret, REVEAL_RATIO);
  return true;
}

export function openStructureSection(connection: EditorAdapterConnection, id: string) {
  if (revealStructureSection(connection, id)) connection.current?.focus();
}

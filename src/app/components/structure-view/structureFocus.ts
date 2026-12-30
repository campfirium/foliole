import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { findSectionIndex, findSubtreeEnd, readLeadFrontmatter, readStructureOutline } from '../../../features/structure-view/model/structureSections';

import { setFocusedStructureSection, useStructureViewStore } from './structureViewStore';

export function isStructureFocused() {
  return useStructureViewStore.getState().focusedId !== null;
}

/** Shows one section with its subsections alone in the text column, or the full text again. */
export function setStructureFocus(adapter: EditorAdapter, id: string | null) {
  const outline = adapter.outline && readStructureOutline(adapter.getContent(), adapter.outline.getSnapshot().items);
  const index = outline ? findSectionIndex(outline, id) : -1;
  const section = outline?.sections[index];
  if (!outline || !section || !adapter.setFocusedRange) {
    adapter.setFocusedRange?.(null);
    setFocusedStructureSection(null);
    return;
  }
  const last = outline.sections[findSubtreeEnd(outline, index) - 1]!;
  adapter.setFocusedRange({ from: section.from + readLeadFrontmatter(outline, section).length, to: last.coreTo });
  setFocusedStructureSection(section.id);
}

/** Runs while the editor is still applying a change, so looking the section up again waits until it is done. */
export function followFocusedSection(adapter: EditorAdapter) {
  const { focusedId } = useStructureViewStore.getState();
  if (focusedId === null) return;
  const range = adapter.getFocusedRange?.();
  if (!range) setFocusedStructureSection(null);
  else if (range.isStale) {
    queueMicrotask(() => {
      if (adapter.getFocusedRange?.()?.isStale) setStructureFocus(adapter, useStructureViewStore.getState().focusedId);
    });
  }
}

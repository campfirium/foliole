import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { planSectionMove, type StructureEditPlan } from '../../../features/structure-view/model/structureEdits';
import type { StructureOutline } from '../../../features/structure-view/model/structureSections';

import type { StructureDropSlot } from './structureDropSlots';
import { readCurrentStructure, revealStructureSection } from './structureViewEditor';

/** Plans against the text as it is now, so an edit can never land on a section that has moved or gone. */
export function applyStructurePlan(connection: EditorAdapterConnection, plan: (outline: StructureOutline) => StructureEditPlan | null) {
  const adapter = connection.current;
  const outline = adapter && readCurrentStructure(adapter);
  const edit = outline ? plan(outline) : null;
  if (!adapter?.applyStructureEdit || !edit || !adapter.applyStructureEdit(edit)) return false;
  adapter.flushContentChanges?.();
  adapter.outline?.settle();
  return true;
}

export function moveStructureSection(connection: EditorAdapterConnection, id: string, slot: StructureDropSlot) {
  const isMoved = applyStructurePlan(connection, outline => planSectionMove(outline, id, slot.beforeId, outline.levels[slot.kind]));
  return isMoved && revealStructureSection(connection, id);
}

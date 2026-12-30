import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { planSectionMove, planSectionText, planSectionTitle, type StructureEditPlan } from '../../../features/structure-view/model/structureEdits';
import { findSectionIndex, readSectionDraft, readSectionMarkdown, type StructureOutline } from '../../../features/structure-view/model/structureSections';

import type { StructureDropSlot } from './structureDropSlots';
import { readCurrentStructure, revealStructureSection } from './structureViewEditor';
import { flashStructureSection, type StructureReplacing } from './structureViewStore';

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

/** Like `applyStructurePlan`, but text that is already as wanted counts as done; only a missing section or a refused write fails. */
function writeSection(connection: EditorAdapterConnection, id: string, plan: (outline: StructureOutline) => StructureEditPlan | null) {
  let isUnchanged = false;
  const isApplied = applyStructurePlan(connection, outline => {
    const edit = plan(outline);
    isUnchanged = !edit && findSectionIndex(outline, id) >= 0;
    return edit;
  });
  return isApplied || isUnchanged;
}

function readOutline(connection: EditorAdapterConnection) {
  return connection.current && readCurrentStructure(connection.current);
}

export function writeStructureTitle(connection: EditorAdapterConnection, id: string, title: string) {
  return writeSection(connection, id, outline => planSectionTitle(outline, id, title));
}

export function readStructureDraft(connection: EditorAdapterConnection, id: string, isIntro: boolean) {
  const outline = readOutline(connection);
  return outline && readSectionDraft(outline, id, isIntro);
}

/** Writes back what was typed over a card. The heading shown nowhere in that editor is put back in front. */
export function writeStructureDraft(connection: EditorAdapterConnection, id: string, heading: string, text: string) {
  const next = heading ? `${heading}\n\n${text}` : text;
  return writeSection(connection, id, outline => planSectionText(outline, id, next, { alignLevels: false, scope: 'own' }));
}

export function readStructureMarkdown(connection: EditorAdapterConnection, id: string, scope: StructureReplacing['scope']) {
  const outline = readOutline(connection);
  return outline && readSectionMarkdown(outline, id, scope);
}

export function replaceStructureText(connection: EditorAdapterConnection, target: Pick<StructureReplacing, 'id' | 'scope'>, text: string) {
  const { id, scope } = target;
  if (!writeSection(connection, id, outline => planSectionText(outline, id, text, { alignLevels: true, scope }))) return false;
  revealStructureSection(connection, id);
  flashStructureSection(id);
  return true;
}

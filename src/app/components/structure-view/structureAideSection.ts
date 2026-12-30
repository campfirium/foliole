import { create } from 'zustand';

import { AIDE_SECTION_MAX_CHARS, type AideSectionContext } from '../../../../lib/core/assistant/aideSectionContext';
import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { findSectionIndex, readSectionBody, readSectionMarkdown } from '../../../features/structure-view/model/structureSections';
import { getStoredAppLocale } from '../../../shared/localization/appLanguage';
import { translate } from '../../../shared/localization/translations';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { readStructureMarkdown } from './structureViewEdits';
import { useStructureViewStore } from './structureViewStore';

/** The section one Aide reply was asked about. `result` is that section's text right after the reply took its place. */
interface AideSectionTarget { id: string; nodeId: string; result: string | null; title: string }

// Kept for this run only: section ids are made anew every time the app starts.
const useAideSectionTargets = create<Record<string, AideSectionTarget>>(() => ({}));

type StructureViewState = ReturnType<typeof useStructureViewStore.getState>;

/** The section picked on the board, unless the user has dropped it or this conversation is not about the open Topic. */
function findReferencedSection(state: StructureViewState, materialIds: readonly string[]) {
  const { currentId, nodeId, outline, unlinkedId } = state;
  if (!nodeId || !outline || !currentId || currentId === unlinkedId || !materialIds.includes(nodeId)) return null;
  const section = outline.sections[findSectionIndex(outline, currentId)];
  return section && (section.rank !== 'lead' || readSectionBody(outline, section)) ? section : null;
}

export function useReferencedSection(materialIds: readonly string[]) {
  return useStructureViewStore(state => findReferencedSection(state, materialIds));
}

export function readReferencedSection(connection: EditorAdapterConnection | undefined, materialIds: readonly string[]) {
  const state = useStructureViewStore.getState();
  const section = findReferencedSection(state, materialIds);
  const markdown = section && connection ? readStructureMarkdown(connection, section.id, 'own') : null;
  if (!section || markdown === null || !state.nodeId) return null;
  const context: AideSectionContext = { markdown, title: section.text };
  return { context, id: section.id, isTooLong: markdown.length > AIDE_SECTION_MAX_CHARS, nodeId: state.nodeId };
}

export function showSectionTooLong() {
  showAppRuntimeNotice(translate(getStoredAppLocale(), 'desktop.structureView.aide.tooLong'));
}

export type ReferencedSection = NonNullable<ReturnType<typeof readReferencedSection>>;

export function rememberAideSection(turnId: string, section: ReferencedSection) {
  useAideSectionTargets.setState({ [turnId]: { id: section.id, nodeId: section.nodeId, result: null, title: section.context.title } });
}

/** Saved conversations come back under the provider's own turn id. */
export function renameAideSectionTurn(turnId: string, savedTurnId: string | undefined) {
  const target = useAideSectionTargets.getState()[turnId];
  if (target && savedTurnId) useAideSectionTargets.setState({ [savedTurnId]: target });
}

export function markAideReplyUsed(turnId: string, connection: EditorAdapterConnection) {
  const target = useAideSectionTargets.getState()[turnId];
  if (target) useAideSectionTargets.setState({ [turnId]: { ...target, result: readStructureMarkdown(connection, target.id, 'own') } });
}

export function readAideTurnId(messageId: string) {
  return messageId.replace(/^user-|:(?:assistant|user)$/g, '');
}

export function useAideSectionTarget(messageId: string) {
  const turnId = readAideTurnId(messageId);
  return useAideSectionTargets(targets => targets[turnId]);
}

/** Null when the section is gone or its Topic is not the one on the board. */
export function useAideTargetText(target: AideSectionTarget | undefined) {
  return useStructureViewStore(({ nodeId, outline }) =>
    target && outline && nodeId === target.nodeId ? readSectionMarkdown(outline, target.id, 'own') : null);
}

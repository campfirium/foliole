import { canCreateSelectionAnnotation } from '../shared/selectionAnnotationEligibility';

import type { CompanionReadingActivity } from './companionReadingActivity';
import {
  createCompanionExistingHighlightDeleteHandler,
  createCompanionExistingHighlightNoteHandler,
  createCompanionExistingHighlightRangeHandler,
  createCompanionSelectionAnnotationHandler
} from './companionSelectionAnnotationController';
import { createCompanionTopicContentSaveHandler } from './companionTopicEditingController';
import { createCompanionTrashRestoreHandler } from './companionTrashController';
import type { useCompanionWorkspaceSync } from './useCompanionWorkspaceSync';

import { supportsCompanionNodeMutationSurface } from '@/shared/platform/companionWorkspaceRuntimeRepository';

type WorkspaceSync = ReturnType<typeof useCompanionWorkspaceSync>;
type Activity = CompanionReadingActivity;

/** The edit, annotation and Trash handlers a Topic reader takes, bound to the open Topic. */
export function resolveNodeMutationProps(workspaceSync: WorkspaceSync, activity: Activity, nodeId: string) {
  return {
    ...(supportsCompanionNodeMutationSurface('topic-content-edit') ? {
      editHistory: { documentId: nodeId, flush: () => activity.flush(),
        adopt: async (id: string, version: string) => { await activity.refreshDraft?.(id, version); },
        refresh: () => workspaceSync.refreshAfterMutation(undefined, nodeId) }
    } : {}),
    ...(supportsCompanionNodeMutationSurface('existing-highlight-edit') ? {
      onAdjustExistingHighlightRange: (...args: Parameters<ReturnType<typeof createCompanionExistingHighlightRangeHandler>>) =>
        activity.run('selection', () => createCompanionExistingHighlightRangeHandler(workspaceSync)(...args)),
      onAddExistingHighlightNote: (...args: Parameters<ReturnType<typeof createCompanionExistingHighlightNoteHandler>>) =>
        activity.run('note', () => createCompanionExistingHighlightNoteHandler(workspaceSync)(...args)),
      onDeleteExistingHighlight: (...args: Parameters<ReturnType<typeof createCompanionExistingHighlightDeleteHandler>>) =>
        activity.flush('delete').then(() => activity.run('delete', () => createCompanionExistingHighlightDeleteHandler(workspaceSync)(...args)))
    } : {}),
    ...(supportsCompanionNodeMutationSurface('selection-annotation') &&
      canCreateSelectionAnnotation(workspaceSync.state.workspace_snapshot?.nodesById[nodeId]) ? {
      onCreateSelectionAnnotation: (...args: Parameters<ReturnType<typeof createCompanionSelectionAnnotationHandler>>) =>
        activity.run('selection', () => createCompanionSelectionAnnotationHandler(workspaceSync)(...args))
    } : {}),
    ...(supportsCompanionNodeMutationSurface('trash-restore') ? {
      onRestoreFromTrash: createCompanionTrashRestoreHandler(workspaceSync)
    } : {}),
    ...(supportsCompanionNodeMutationSurface('topic-content-edit') &&
      ['topic', 'item'].includes(workspaceSync.state.workspace_snapshot?.nodesById[nodeId]?.kind ?? '') ? {
      onSaveArticleContent: createCompanionTopicContentSaveHandler(workspaceSync)
    } : {})
  };
}

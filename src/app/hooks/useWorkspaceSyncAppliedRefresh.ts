import { useEffect } from 'react';

import { FOLDER_LIST_SORT_MEMORY_SETTING_KEY } from '../../../lib/platform/folderListSortMemoryContract';
import { FOLDER_LIST_VIEW_SETTING_KEY } from '../../../lib/platform/folderListViewContract';
import { refreshReviewTrainingParameters } from '../../features/review/model/reviewTrainingSession';
import { loadReviewSchedulerSettings } from '../../features/settings/model/reviewSchedulerSettings';
import { hydrateDiveTargets } from '../../shared/platform/desktop/diveTargetStore';
import { hydrateFolderListSortMemory } from '../../shared/platform/desktop/folderListSortMemoryStore';
import { hydrateFolderListViews } from '../../shared/platform/desktop/folderListViewStore';
import { hydrateRuntimeSystemEntryDisplayNames } from '../../shared/platform/desktop/systemEntryDisplayNamesRuntimeRepository';
import {
  onWorkspaceContentChanged,
  onWorkspaceSyncApplied
} from '../../shared/platform/runtimeShellEvents';
import { requestWorkspaceStateRefresh, requestWorkspaceSyncRefresh } from '../../store/workspaceRefreshScheduler';
import { useWorkspaceStore } from '../../store/workspaceStore';

type WorkspaceSyncAppliedPayload = Parameters<Parameters<typeof onWorkspaceSyncApplied>[0]>[0];

const NON_WORKSPACE_OBJECT_TYPES = new Set([
  'external_folder',
  'import_source',
  'node_open_state',
  'setting',
  'watched_folder'
]);

export function syncAppliedChangesWorkspace(payload: WorkspaceSyncAppliedPayload) {
  if (payload.appliedNodeIds.length > 0 || payload.appliedReviewOpIds.length > 0) return true;
  return payload.appliedObjectIds.some((identity) => {
    const separator = identity.indexOf(':');
    if (separator < 0) return true;
    const objectType = identity.slice(0, separator);
    // Desktop view state is host scoped; only Android candidates can materialize in this desktop workspace.
    if (objectType === 'view_state') return identity.startsWith('view_state:session_resume:android:');
    return !NON_WORKSPACE_OBJECT_TYPES.has(objectType);
  });
}

function refreshDiveTargets() {
  void hydrateDiveTargets(useWorkspaceStore.getState().libraryScope ?? undefined).catch(() => undefined);
}

export function useWorkspaceSyncAppliedRefresh() {
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void onWorkspaceSyncApplied((payload) => {
      if (!disposed) {
        if (payload.appliedObjectIds.some(id => id.includes(':review_training/'))) refreshReviewTrainingParameters();
        if (payload.appliedObjectIds.some(id => id.endsWith(':review_scheduler_settings'))) {
          void loadReviewSchedulerSettings();
        }
        if (payload.appliedObjectIds.some(id => id.includes(':dive_target/'))) refreshDiveTargets();
        if (payload.workspaceScope && payload.libraryScope) {
          requestWorkspaceSyncRefresh(payload.workspaceScope, payload.libraryScope);
        } else if (syncAppliedChangesWorkspace(payload)) requestWorkspaceStateRefresh('sync-applied');
        void hydrateRuntimeSystemEntryDisplayNames().catch(() => undefined);
        if (payload.appliedObjectIds.some(id => id.endsWith(`:${FOLDER_LIST_SORT_MEMORY_SETTING_KEY}`))) {
          const libraryScope = useWorkspaceStore.getState().libraryScope;
          if (libraryScope && (!payload.libraryScope || payload.libraryScope === libraryScope)) {
            void hydrateFolderListSortMemory({ demo: false, libraryScope }).catch(() => undefined);
          }
        }
        if (payload.appliedObjectIds.some(id => id.endsWith(`:${FOLDER_LIST_VIEW_SETTING_KEY}`))) {
          const libraryScope = useWorkspaceStore.getState().libraryScope;
          if (libraryScope && (!payload.libraryScope || payload.libraryScope === libraryScope)) {
            void hydrateFolderListViews({ demo: false, libraryScope }).catch(() => undefined);
          }
        }
      }
    }).then((nextUnlisten) => {
      if (disposed) {
        nextUnlisten?.();
        return;
      }
      unlisten = nextUnlisten;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
}

export function useWorkspaceContentChangedRefresh() {
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void onWorkspaceContentChanged((payload) => {
      if (!disposed && payload.refreshWorkspace !== false) {
        if (payload.libraryScope && useWorkspaceStore.getState().libraryScope
            && payload.libraryScope !== useWorkspaceStore.getState().libraryScope) return;
        refreshDiveTargets();
        if (payload.workspaceScope && payload.libraryScope) {
          requestWorkspaceSyncRefresh(payload.workspaceScope, payload.libraryScope, 'content-changed');
        } else requestWorkspaceStateRefresh('content-changed');
      }
    }).then((nextUnlisten) => {
      if (disposed) {
        nextUnlisten?.();
        return;
      }
      unlisten = nextUnlisten;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
}

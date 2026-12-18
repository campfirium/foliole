import { useLayoutEffect } from 'react';

import { hydrateDiveTargets } from '../../shared/platform/desktop/diveTargetStore';
import { hydrateFolderListSortMemory } from '../../shared/platform/desktop/folderListSortMemoryStore';
import { hydrateFolderListViews } from '../../shared/platform/desktop/folderListViewStore';
import { useDemoRuntimeState } from '../../shared/platform/runtime/demoRuntime';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { useSystemEntryDisplayNamesHydration } from './useSystemEntryDisplayNamesHydration';

/** Loads the library settings the desktop shows everywhere: system entry names, each list's sort and view choices and Dive dates. */
export function useLibrarySettingsHydration() {
  useSystemEntryDisplayNamesHydration();
  const { isDemo, startedAt } = useDemoRuntimeState();

  const libraryScope = useWorkspaceStore(state => state.libraryScope);
  useLayoutEffect(() => {
    void hydrateFolderListSortMemory({ demo: isDemo, libraryScope }).catch(() => undefined);
    void hydrateFolderListViews({ demo: isDemo, libraryScope }).catch(() => undefined);
    void hydrateDiveTargets(libraryScope).catch(() => undefined);
  }, [isDemo, libraryScope, startedAt]);
}

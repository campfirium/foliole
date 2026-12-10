import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore,
  type Dispatch, type ReactNode, type SetStateAction } from 'react';

import { HOME_NODE_ID } from '../../lib/core/database/specialNodeIds';
import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { getCompanionReadingScope, subscribeCompanionReadingScope } from '../shared/platform/companion/reading/companionReadingScope';
import { loadCompanionNavigationResume, saveCompanionNavigationResume } from '../shared/platform/companion/runtime/companionNavigationResume';
import { CompanionBrowseChildTopicsMigrationError, hydrateCompanionBrowseShowChildTopics } from '../shared/platform/companion/settings/companionBrowseChildTopicsStore';
import {
  hydrateCompanionFolderListSortMemory,
  readCompanionFolderListSort,
  rememberCompanionFolderListSort
} from '../shared/platform/companion/settings/companionFolderListSortMemoryStore';
import { hydrateCompanionNavPreferences } from '../shared/platform/companion/settings/companionNavPreferencesStore';
import { isAvailableNativeCompanionRuntime } from '../shared/platform/companionWorkspaceRuntimeRepository';

import { readLegacyCompanionBrowseSort, restoreCompanionNavigation, type CompanionNavigationState } from './companionNavigationState';
import { CompanionWorkspaceSyncLoading } from './CompanionWorkspaceSyncLoading';

type Navigation = { flush(): Promise<void>; saveForReload(update: Partial<CompanionNavigationState>): Promise<void>;
  state: CompanionNavigationState; setState: Dispatch<SetStateAction<CompanionNavigationState>> };
const Context = createContext<Navigation | null>(null);

export function useCompanionNavigationField<K extends keyof CompanionNavigationState>(
  key: K, initial: CompanionNavigationState[K]
): [CompanionNavigationState[K], Dispatch<SetStateAction<CompanionNavigationState[K]>>] {
  const navigation = useContext(Context);
  const [local, setLocal] = useState(initial);
  const setNavigation = navigation?.setState;
  const setValue = useCallback<Dispatch<SetStateAction<CompanionNavigationState[K]>>>((value) => {
    if (!setNavigation) { setLocal(value); return; }
    setNavigation(current => ({ ...current,
      [key]: typeof value === 'function' ? value(current[key]) : value }));
  }, [key, setNavigation]);
  return [navigation ? navigation.state[key] : local, setValue];
}

const noPendingNavigation = async () => {};
export function useCompanionNavigationFlush() { return useContext(Context)?.flush ?? noPendingNavigation; }

export function useCompanionNavigationSaveForReload() {
  return useContext(Context)?.saveForReload ?? noPendingNavigation;
}

export function useHasCompanionNavigation() { return useContext(Context) !== null; }

export function CompanionNavigationProvider(props: {
  children: ReactNode; ready: boolean; snapshot: WorkspaceSnapshot | null; libraryScope: string;
}) {
  const scope = useSyncExternalStore(subscribeCompanionReadingScope, getCompanionReadingScope);
  if (!isAvailableNativeCompanionRuntime()) return <>{props.children}</>;
  // Database replacement retires the entire navigation owner and its in-flight hydration.
  return <NavigationOwner key={props.libraryScope} {...props} scope={scope} />;
}

/** Moves the single Browse sort older navigation kept into the home list's record, unless home already has one. */
async function migrateLegacyBrowseSort(value: string | null) {
  let legacy: ReturnType<typeof readLegacyCompanionBrowseSort>;
  try { legacy = readLegacyCompanionBrowseSort(value); } catch { return; }
  if (!legacy || readCompanionFolderListSort(HOME_NODE_ID)) return;
  await rememberCompanionFolderListSort(HOME_NODE_ID, legacy, { direction: 'desc', key: 'dateSaved' });
}

function NavigationOwner(props: {
  children: ReactNode; ready: boolean; snapshot: WorkspaceSnapshot | null; libraryScope: string; scope: object;
}) {
  const [loaded, setLoaded] = useState<{ scope: object; state: CompanionNavigationState } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const pendingWrite = useRef<Promise<void>>(Promise.resolve());
  const flush = useCallback(() => pendingWrite.current, []);
  const hasWorkspace = Boolean(props.snapshot);
  useEffect(() => {
    if (!props.ready) return;
    let cancelled = false;
    void Promise.all([loadCompanionNavigationResume(props.libraryScope), hydrateCompanionFolderListSortMemory(),
      hydrateCompanionNavPreferences(),
      hydrateCompanionBrowseShowChildTopics().catch(error => {
        if (!(error instanceof CompanionBrowseChildTopicsMigrationError)) throw error;
        console.warn('[browse-child-topics] migration will retry on reopen', error);
      })])
      .then(async ([value, , navPrefs]) => {
        await migrateLegacyBrowseSort(value);
        if (!cancelled) {
          setLoaded({
            scope: props.scope,
            state: restoreCompanionNavigation(value, props.snapshot, { feedEnabled: navPrefs.feedEnabled })
          });
        }
      }).catch(reason => { if (!cancelled) setError(reason); });
    return () => { cancelled = true; };
    // Snapshot refreshes do not replace user-owned navigation.
  }, [props.ready, props.libraryScope, props.scope, hasWorkspace]);
  const setState = useCallback<Dispatch<SetStateAction<CompanionNavigationState>>>(update => {
    setLoaded(current => current ? { ...current,
      state: typeof update === 'function' ? update(current.state) : update } : current);
  }, []);
  async function saveForReload(update: Partial<CompanionNavigationState>) {
    await pendingWrite.current;
    if (!loaded || loaded.scope !== props.scope) throw new Error('Navigation is not ready.');
    await saveCompanionNavigationResume(props.libraryScope, JSON.stringify({ ...loaded.state, ...update }));
  }
  useEffect(() => {
    if (!props.ready || !loaded || loaded.scope !== props.scope) return;
    pendingWrite.current = saveCompanionNavigationResume(props.libraryScope, JSON.stringify(loaded.state));
    void pendingWrite.current.catch(setError);
  }, [loaded, props.ready, props.libraryScope, props.scope]);
  if (error) throw error;
  if (!props.ready || !loaded || loaded.scope !== props.scope) return <CompanionWorkspaceSyncLoading fullScreen />;
  return <Context.Provider value={{ state: loaded.state, setState, flush, saveForReload }}>{props.children}</Context.Provider>;
}

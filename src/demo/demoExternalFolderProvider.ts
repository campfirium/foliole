import type { ExternalFolderRuntimeProvider } from '../shared/platform/externalFolderRuntime';
import type {
  RuntimeExternalSearchBrowseEntry,
  RuntimeExternalSearchFolder
} from '../shared/platform/externalSearchRuntimeRepository';

import {
  type BrowserDirectoryHandle,
  type DemoExternalFileRecord,
  importDemoExternalDocument,
  indexTopLevelFolder,
  loadDemoExternalPreview
} from './demoExternalFolderIndex';
import {
  createDemoSampleFolder,
  DEMO_SAMPLE_FOLDER_ID,
  listDemoSampleEntries,
  loadDemoSamplePreview
} from './demoExternalSampleFolder';
import { resolveDemoLocalePathSegment } from './demoRoutes';

type BrowserWindowWithDirectoryPicker = Window & {
  showDirectoryPicker?: () => Promise<BrowserDirectoryHandle>;
};

interface DemoExternalFolderProviderState {
  entriesByFolderId: Map<string, RuntimeExternalSearchBrowseEntry[]>;
  fileRecords: Map<string, DemoExternalFileRecord>;
  folderHandles: Map<string, BrowserDirectoryHandle>;
  folders: RuntimeExternalSearchFolder[];
  listeners: Set<(folders: RuntimeExternalSearchFolder[]) => void>;
  sampleLocale: string;
}

export function createDemoExternalFolderProvider(): ExternalFolderRuntimeProvider {
  const state = createProviderState();
  return {
    importDocument: (absolutePath) => importDemoExternalDocument(state.fileRecords.get(absolutePath) ?? null),
    loadBrowseEntries: (folderId) => Promise.resolve(folderId === DEMO_SAMPLE_FOLDER_ID
      ? listDemoSampleEntries(currentLocale())
      : state.entriesByFolderId.get(folderId) ?? []),
    loadFolders: () => Promise.resolve(listFolders(state)),
    loadPreview: async (absolutePath) => loadDemoSamplePreview(currentLocale(), absolutePath)
      ?? await loadDemoExternalPreview(state.fileRecords.get(absolutePath) ?? null),
    rebuildIndex: (folderId) => rebuildIndex(state, folderId),
    saveFolders: (folders) => saveFolders(state, folders),
    canSelectFolderPath: () => Boolean((window as BrowserWindowWithDirectoryPicker).showDirectoryPicker),
    selectFolderPath: () => selectFolderPath(state),
    subscribeFolders: (listener) => subscribeFolders(state, listener)
  };
}

function createProviderState(): DemoExternalFolderProviderState {
  return {
    entriesByFolderId: new Map(),
    fileRecords: new Map(),
    folderHandles: new Map(),
    folders: [],
    listeners: new Set(),
    sampleLocale: currentLocale()
  };
}

function currentLocale() {
  return resolveDemoLocalePathSegment(window.location.pathname);
}

/** The built-in sample comes first, ahead of the folders the visitor connects. */
function listFolders(state: DemoExternalFolderProviderState) {
  return [createDemoSampleFolder(currentLocale()), ...state.folders];
}

async function indexFolder(state: DemoExternalFolderProviderState, directoryHandle: BrowserDirectoryHandle) {
  const indexed = await indexTopLevelFolder(directoryHandle);
  state.folderHandles.set(indexed.folder.id, directoryHandle);
  state.entriesByFolderId.set(indexed.folder.id, indexed.entries);
  indexed.records.forEach((record) => state.fileRecords.set(record.locator, record));
  state.folders = [...state.folders.filter((folder) => folder.folderPath !== indexed.folder.folderPath), indexed.folder];
  notifyFolders(state);
  return indexed.folder.folderPath;
}

async function rebuildIndex(state: DemoExternalFolderProviderState, folderId?: string) {
  // The sample only changes with the page language.
  if (folderId === DEMO_SAMPLE_FOLDER_ID && state.sampleLocale !== currentLocale()) {
    state.sampleLocale = currentLocale();
    notifyFolders(state);
  }
  const targetIds = folderId ? [folderId] : [...state.folderHandles.keys()];
  for (const targetId of targetIds) {
    const handle = state.folderHandles.get(targetId);
    if (handle) await indexFolder(state, handle);
  }
  return listFolders(state);
}

function saveFolders(state: DemoExternalFolderProviderState, nextFolders: RuntimeExternalSearchFolder[]) {
  const nextIds = new Set(nextFolders.map((folder) => folder.id));
  state.folders = nextFolders.length === 0
    ? []
    : state.folders.filter((folder) =>
      nextIds.has(folder.id) || nextFolders.some((candidate) => candidate.folderPath === folder.folderPath)
    );
  notifyFolders(state);
  return Promise.resolve(listFolders(state));
}

async function selectFolderPath(state: DemoExternalFolderProviderState) {
  const picker = (window as BrowserWindowWithDirectoryPicker).showDirectoryPicker;
  if (!picker) throw new Error('This browser does not support choosing folders in the Live Demo.');
  try {
    return await indexFolder(state, await picker());
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
}

function subscribeFolders(
  state: DemoExternalFolderProviderState,
  listener: (folders: RuntimeExternalSearchFolder[]) => void
) {
  state.listeners.add(listener);
  return () => state.listeners.delete(listener);
}

function notifyFolders(state: DemoExternalFolderProviderState) {
  state.listeners.forEach((listener) => listener(listFolders(state)));
}

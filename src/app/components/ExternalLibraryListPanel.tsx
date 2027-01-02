import { useCallback, useMemo, useRef, useState } from 'react';

import { externalFolderListSortId } from '../../../lib/platform/folderListSortMemoryContract';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import type {
  ExternalLibraryBrowseEntry,
  ExternalLibraryFolder
} from '../../shared/platform/externalLibraryBrowseRepository';
import { useWorkspaceContentSort } from '../hooks/useWorkspaceContentSort';

import { useExternalDocumentLastOpenedAt } from './externalDocumentLastOpenedAt';
import { listTrashableFolderIds } from './ExternalFileTrashMenu';
import {
  resolveExternalBrowseSelection,
  type ExternalLibrarySelection
} from './externalLibraryBrowseModel';
import { ExternalDocumentListBody, getExternalDocumentId } from './ExternalLibraryDocumentRows';
import { resolveExternalDocuments } from './externalLibraryListModel';
import { ExternalLibraryListToolbar } from './ExternalLibraryListToolbar';
import { normalizeWorkspaceContentSort, sortExternalDocuments } from './workspaceContentSort';
import { useStableWorkspaceContentItems } from './workspaceStableContentSort';

interface ExternalLibraryListPanelProps {
  entriesByFolderId: Record<string, ExternalLibraryBrowseEntry[] | undefined>;
  folders: ExternalLibraryFolder[];
  onOpenExternalSelection: (selection: ExternalLibrarySelection) => void;
  selection: ExternalLibrarySelection;
}

function containsQuery(value: string, query: string) {
  return value.toLocaleLowerCase().includes(query.toLocaleLowerCase());
}

export function ExternalLibraryListPanel(props: ExternalLibraryListPanelProps) {
  const t = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const lastOpenedAtByPath = useExternalDocumentLastOpenedAt();
  const browseSelection = resolveExternalBrowseSelection(props.selection);
  const contentSort = useWorkspaceContentSort(resolveExternalListSortId(browseSelection));
  const normalizedSort = normalizeWorkspaceContentSort(contentSort.sort, ['modifiedAt', 'lastOpenedAt', 'name']);
  const trashableFolderIds = useMemo(() => listTrashableFolderIds(props.folders), [props.folders]);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const documents = useExternalDocumentListState(
    { ...props, selection: browseSelection },
    searchQuery,
    normalizedSort,
    lastOpenedAtByPath,
    contentSort.sortRefreshVersion
  );

  return (
    <aside aria-label={t('desktop.externalLibrary.currentFolderContents')} className="workspace-region-main-topic flex min-h-0 min-w-0 flex-1 flex-col text-foreground">
      <ExternalLibraryListToolbar
        contentSort={contentSort}
        normalizedSort={normalizedSort}
        canRefresh={!isSampleSelection(props.folders, browseSelection)}
        onChangeSearchQuery={setSearchQuery}
        searchQuery={searchQuery}
        selection={browseSelection}
      />
      <div ref={scrollContainerRef} className="app-scrollbar workspace-region-main-topic min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2 pt-2">
        <ExternalDocumentListBody
          documents={documents.documents}
          isLoading={documents.isLoading}
          onOpenExternalSelection={props.onOpenExternalSelection}
          scrollContainerRef={scrollContainerRef}
          selection={props.selection}
          trashableFolderIds={trashableFolderIds}
        />
      </div>
    </aside>
  );
}

function isSampleSelection(folders: ExternalLibraryFolder[], selection: ExternalLibrarySelection) {
  const shown = 'folderId' in selection ? folders.filter((folder) => folder.id === selection.folderId) : folders;
  return shown.length > 0 && shown.every((folder) => folder.isSample);
}

function resolveExternalListSortId(selection: ExternalLibrarySelection) {
  if (!('folderId' in selection)) return selection.kind === 'group' ? `external-group:${selection.groupId}` : 'external-root';
  return externalFolderListSortId(
    selection.folderId,
    selection.kind === 'directory' ? selection.directoryPath : null
  );
}

function useExternalDocumentListState(
  props: ExternalLibraryListPanelProps,
  searchQuery: string,
  sort: ReturnType<typeof useWorkspaceContentSort>['sort'],
  lastOpenedAtByPath: Record<string, string | undefined>,
  sortRefreshVersion: number
) {
  const { entriesByFolderId, folders, selection } = props;
  const { items, isLoading, scopeKey } = useMemo(
    () => resolveExternalDocuments(folders, entriesByFolderId, selection),
    [entriesByFolderId, folders, selection]
  );

  // A new filtered array or sorter per render re-sorted the whole folder on every render.
  const filteredDocuments = useMemo(
    () =>
      items.filter(
        (document) =>
          !searchQuery.trim() ||
          containsQuery(document.relativePath, searchQuery) ||
          containsQuery(document.fileName, searchQuery) ||
          containsQuery(document.title, searchQuery) ||
          containsQuery(document.openingText ?? '', searchQuery)
      ),
    [items, searchQuery]
  );
  const sortItems = useCallback(
    (items: typeof filteredDocuments) => sortExternalDocuments(items, sort, lastOpenedAtByPath),
    [lastOpenedAtByPath, sort]
  );
  const documents = useStableWorkspaceContentItems({
    getItemId: getExternalDocumentId,
    items: filteredDocuments,
    refreshKey: sortRefreshVersion,
    scopeKey,
    sort,
    sortItems
  });
  return {
    documents,
    isLoading
  };
}

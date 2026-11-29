import { useWorkspaceContentSort } from '../hooks/useWorkspaceContentSort';

export function useWorkspaceTopicTreeContentSort(activeFolderId: string, defaultToManual: boolean) {
  // A dive's tree row carries a prefix; its main list remembers the sort under the dive id itself.
  const listId = activeFolderId.replace(/^dive:/, '');
  return useWorkspaceContentSort(
    listId,
    defaultToManual ? { direction: 'asc', key: 'manual' } : { direction: 'desc', key: 'modifiedAt' }
  );
}

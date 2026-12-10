import { useCallback, useMemo, useRef } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import type { WorkspaceMoveNavigation } from '../../store/workspaceMoveNodes';
import type { AppMoveToNodeState } from '../hooks/appMoveToNodeState';

import { WorkspaceDestinationPalette } from './WorkspaceDestinationPalette';
import { findMoveFolders } from './workspaceMoveFolderSearch';
import { buildNodeSearchIndex } from './workspaceNodeSearch';

export function WorkspaceMoveToPalette({ state }: { state: AppMoveToNodeState }) {
  const t = useTranslation();
  const busy = useRef(false);
  const destinations = useMemo(() => buildNodeSearchIndex(
    state.nodeOrder, state.nodesById, state.trashedNodeIds, { showTopLevelLabel: false }
  ), [state.nodeOrder, state.nodesById, state.trashedNodeIds]);

  const findDestinations = useCallback((query: string) => findMoveFolders(destinations, state.recentNodeIds, query)
    .map((folder, index, results) => ({
      ...folder,
      section: folder.group && folder.group !== results[index - 1]?.group
        ? t(folder.group === 'recent' ? 'desktop.palette.move.recentFolders' : 'desktop.palette.move.folders')
        : undefined
    })), [destinations, state.recentNodeIds, t]);

  async function move(id: string, navigation: WorkspaceMoveNavigation) {
    if (busy.current) return;
    busy.current = true;
    try {
      await state.onOpenNode(id, navigation);
    } finally {
      busy.current = false;
    }
  }

  const label = t('desktop.palette.move.dialog');
  return <WorkspaceDestinationPalette action={t('desktop.palette.move.execute')}
    goAction={t('desktop.palette.move.executeAndGo')}
    dialogLabel={label} emptyLabel={t('desktop.palette.move.empty')} findDestinations={findDestinations}
    noResultsLabel={t('desktop.palette.move.noResults')}
    onClose={() => { if (!busy.current) state.onClose(); }} onSelect={(id, navigation) => void move(id, navigation)}
    placeholder={t('desktop.palette.move.searchFolders')} />;
}

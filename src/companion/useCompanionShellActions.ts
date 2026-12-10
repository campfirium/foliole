import { useCallback, useState } from 'react';

import { parseLiteralUnion } from '../shared/lib/parseLiteralUnion';
import { useCompanionNavPreferences } from '../shared/platform/companion/settings/companionNavPreferencesStore';
import type { CompanionExternalDirectory } from '../shared/platform/companionExternalDocuments';

import type { CompanionTabAction } from './CompanionFloatingBars';
import { COMPANION_SECONDARY_DESTINATIONS, type CompanionSecondaryDestinationId } from './CompanionTabsConfig';
import type { useCompanionArticleSurface } from './useCompanionArticleSurface';
import type { useCompanionBrowseSortState } from './useCompanionBrowseSortState';
import type { useCompanionDirectorySelectionState } from './useCompanionDirectorySelectionState';
import type { CompanionSettingsPage } from './useCompanionSyncSettingsPage';
import { useCompanionTopBarProps } from './useCompanionTopBarProps';
import type { useCompanionWorkspaceSync } from './useCompanionWorkspaceSync';

const SECONDARY_DESTINATION_IDS = COMPANION_SECONDARY_DESTINATIONS.map((destination) => destination.id);

function resolveActiveSecondaryDestination(args: {
  activeAction: CompanionTabAction;
  isBrowseDirectoryOpen: boolean;
  settingsPage: CompanionSettingsPage;
}): CompanionSecondaryDestinationId | null {
  if (args.activeAction === 'recent' && args.isBrowseDirectoryOpen) return 'directory';
  if (args.activeAction === 'more' && args.settingsPage !== 'list') {
    return parseLiteralUnion(args.settingsPage, SECONDARY_DESTINATION_IDS);
  }
  return null;
}

function useCompanionSecondaryDestinations(args: {
  activeAction: CompanionTabAction;
  isBrowseDirectoryOpen: boolean;
  settingsPage: CompanionSettingsPage;
  setIsBrowseDirectoryOpen(open: boolean): void;
  setSettingsPage(page: CompanionSettingsPage): void;
  surface: ReturnType<typeof useCompanionArticleSurface>;
}) {
  const handleSecondaryDestination = (destinationId: CompanionSecondaryDestinationId) => {
    if (destinationId === 'directory') {
      args.surface.handleTabAction('recent');
      args.setIsBrowseDirectoryOpen(true);
      return;
    }
    args.surface.handleTabAction('more');
    args.setSettingsPage(destinationId);
  };
  const activeSecondaryDestinationId = resolveActiveSecondaryDestination(args);
  return { activeSecondaryDestinationId, handleSecondaryDestination };
}

function handlePrimaryNavigationAction(args: {
  action: CompanionTabAction;
  isBrowseDirectoryOpen: boolean;
  setIsBrowseDirectoryOpen(open: boolean): void;
  setSettingsPage(page: CompanionSettingsPage): void;
  surface: ReturnType<typeof useCompanionArticleSurface>;
  toggleHomeQuickSort(): void;
}) {
  if (args.action === 'recent' && args.surface.activeAction === 'recent'
    && !args.isBrowseDirectoryOpen && !args.surface.selectedBrowseNodeId && !args.surface.isFlowBrowsing) {
    args.toggleHomeQuickSort();
  }
  args.surface.handleTabAction(args.action);
  if (args.action === 'recent') args.setIsBrowseDirectoryOpen(false);
  if (args.action === 'more') args.setSettingsPage('list');
}

function useCompanionInlineSearchActions(args: {
  feedEnabled: boolean;
  openDirectory(): void;
  openRecent(): void;
  surface: ReturnType<typeof useCompanionArticleSurface>;
}) {
  const [searchReturnTarget, setSearchReturnTarget] = useState<'directory' | 'browse' | null>(null);
  const [searchFocusToken, setSearchFocusToken] = useState(0);
  const handleOpenInlineSearch = useCallback((origin: 'directory' | 'browse') => {
    setSearchReturnTarget(origin);
    setSearchFocusToken(token => token + 1);
    args.surface.handleTabAction('search');
  }, [args.surface]);
  const handleExitInlineSearch = searchReturnTarget !== null || args.feedEnabled ? () => {
    const target = searchReturnTarget;
    setSearchReturnTarget(null);
    if (target === 'directory') args.openDirectory();
    else args.openRecent();
  } : undefined;
  return {
    clearReturnTarget: () => setSearchReturnTarget(null),
    handleExitInlineSearch,
    handleOpenInlineSearch,
    searchFocusToken
  };
}

type CompanionShellActionsArgs = {
  browseSortDirection: ReturnType<typeof useCompanionBrowseSortState>['browseSortDirection'];
  browseSortKey: ReturnType<typeof useCompanionBrowseSortState>['browseSortKey'];
  directoryState: ReturnType<typeof useCompanionDirectorySelectionState>;
  externalDirectory: CompanionExternalDirectory;
  isBrowseDirectoryOpen: boolean;
  setBrowseSortDirection: ReturnType<typeof useCompanionBrowseSortState>['setBrowseSortDirection'];
  setBrowseSortKey: ReturnType<typeof useCompanionBrowseSortState>['setBrowseSortKey'];
  setIsBrowseDirectoryOpen(open: boolean): void;
  setIsCaptureSheetOpen(open: boolean): void;
  setSettingsPage(page: CompanionSettingsPage): void;
  settingsPage: CompanionSettingsPage;
  surface: ReturnType<typeof useCompanionArticleSurface>;
  toggleHomeQuickSort: ReturnType<typeof useCompanionBrowseSortState>['toggleHomeQuickSort'];
  workspaceSync: ReturnType<typeof useCompanionWorkspaceSync>;
};

export function useCompanionShellActions(args: CompanionShellActionsArgs) {
  const { feedEnabled } = useCompanionNavPreferences();
  const rawSecondary = useCompanionSecondaryDestinations({
    activeAction: args.surface.activeAction,
    isBrowseDirectoryOpen: args.isBrowseDirectoryOpen,
    settingsPage: args.settingsPage,
    setIsBrowseDirectoryOpen: args.setIsBrowseDirectoryOpen,
    setSettingsPage: args.setSettingsPage,
    surface: args.surface
  });
  const navigatePrimary = (action: CompanionTabAction) => handlePrimaryNavigationAction({
    action,
    isBrowseDirectoryOpen: args.isBrowseDirectoryOpen,
    setIsBrowseDirectoryOpen: args.setIsBrowseDirectoryOpen,
    setSettingsPage: args.setSettingsPage,
    surface: args.surface,
    toggleHomeQuickSort: args.toggleHomeQuickSort
  });
  const inlineSearch = useCompanionInlineSearchActions({
    feedEnabled,
    openDirectory: () => rawSecondary.handleSecondaryDestination('directory'),
    openRecent: () => navigatePrimary('recent'),
    surface: args.surface
  });
  const topBarProps = useCompanionTopBarProps({
    browseSortDirection: args.browseSortDirection,
    browseSortKey: args.browseSortKey,
    resetDirectorySelection: args.directoryState.resetDirectorySelection,
    directorySelection: args.directoryState.directorySelection,
    externalDirectory: args.externalDirectory,
    isBrowseDirectoryOpen: args.isBrowseDirectoryOpen,
    onExitSearch: inlineSearch.handleExitInlineSearch,
    setBrowseSortDirection: args.setBrowseSortDirection,
    setBrowseSortKey: args.setBrowseSortKey,
    setIsBrowseDirectoryOpen: args.setIsBrowseDirectoryOpen,
    setIsCaptureSheetOpen: args.setIsCaptureSheetOpen,
    setSettingsPage: args.setSettingsPage,
    settingsPage: args.settingsPage,
    surface: args.surface,
    workspaceSync: args.workspaceSync
  });
  return {
    handleExitInlineSearch: inlineSearch.handleExitInlineSearch,
    handleNavigationAction: (action: CompanionTabAction) => { inlineSearch.clearReturnTarget(); navigatePrimary(action); },
    handleOpenInlineSearch: inlineSearch.handleOpenInlineSearch,
    searchFocusToken: inlineSearch.searchFocusToken,
    secondaryDestinations: {
      activeSecondaryDestinationId: rawSecondary.activeSecondaryDestinationId,
      handleSecondaryDestination: (destinationId: CompanionSecondaryDestinationId) => {
        inlineSearch.clearReturnTarget();
        rawSecondary.handleSecondaryDestination(destinationId);
      }
    },
    topBarProps
  };
}

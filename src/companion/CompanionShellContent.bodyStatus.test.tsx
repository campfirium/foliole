import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CompanionReadingActivity } from './companionReadingActivity';
import { renderCompanionShellContent } from './CompanionShellContent';

function createSurface(bodyStatus: 'empty' | 'failed' | 'missing', title: string) {
  return {
    activeAction: 'recent',
    effectiveReviewSession: { currentCard: null },
    browseReturnNodeId: null,
    readingActivity: new CompanionReadingActivity('topic-1', () => {}),
    browsedFolder: null,
    readableArticle: {
      bodyStatus,
      content: '',
      hideTitleHeading: false,
      nodeId: 'topic-1',
      persistedNodeViewState: null,
      pdfAttachmentId: null,
      textAnchorDecorations: [],
      title
    },
    recentArticles: [],
    selectedBrowseNodeId: 'topic-1'
  };
}

function renderSurface(bodyStatus: 'empty' | 'failed' | 'missing', title: string, directory = false) {
  return render(renderCompanionShellContent({
    browseSortDirection: 'desc',
    browseSortKey: 'dateLastOpened',
    directorySelection: directory ? { kind: 'internal', nodeId: 'folder' } : { kind: 'root' },
    hasSnapshot: true,
    isBrowseDirectoryOpen: directory,
    isSearchArticleOpen: false,
    onBackDirectorySelection: vi.fn(),
    onBackToSettingsList: vi.fn(),
    onChangeDirectorySelection: vi.fn(),
    onExitSearchArticle: vi.fn(),
    onExitSearchExternalDocument: vi.fn(),
    onExitSearchFeedItem: vi.fn(),
    onExitSearchPdf: vi.fn(),
    onOpenSearchExternalDocument: vi.fn(),
    onOpenSearchFeedItem: vi.fn(),
    onOpenSearchPdf: vi.fn(),
    onOpenSearchTopic: vi.fn(),
    onOpenSyncSettings: vi.fn(),
    onOpenSyncSettingsPage: vi.fn(),
    onResetDirectorySelection: vi.fn(),
    onSelectReviewBreadcrumbItem: vi.fn(),
    reviewBreadcrumbItems: [],
    searchExternalDocument: null,
    searchFeedItemId: null,
    searchPdfResult: null,
    settingsPage: 'list',
    surface: createSurface(bodyStatus, title) as never,
    workspaceError: null,
    workspaceSync: {
      isWorkspaceSyncStateReady: true,
      state: { endpoint_url: null, remembered_targets: [], workspace_snapshot: directory ? {
        nodeOrder: ['folder', 'topic-1', 'topic-2'], trashedNodeIds: [], untitledSequenceByParent: {},
        nodesById: { folder: { id: 'folder', kind: 'folder', title: 'Folder', parentNodeId: null },
          'topic-1': { id: 'topic-1', kind: 'topic', title: 'A', content: '', bodyStatus, parentNodeId: 'folder', updatedAt: '' },
          'topic-2': { id: 'topic-2', kind: 'topic', title: 'B', content: 'Body', parentNodeId: 'folder', updatedAt: '' } }
      } : null }
    } as never
  }));
}

describe('CompanionShellContent body status', () => {
  it('shows a syncing state when the topic body blob is not local yet', () => {
    renderSurface('missing', 'Synced topic');
    expect(screen.getByText('Waiting for topic body.')).toBeInTheDocument();
    expect(screen.getByText('This device has the topic list, but this body has not reached the device yet.')).toBeInTheDocument();
  });

  it('does not offer the next topic before the current body arrives', () => {
    renderSurface('missing', 'Synced topic', true);
    expect(screen.getByText('Waiting for topic body.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Next topic/ })).not.toBeInTheDocument();
  });

  it('marks a topic with no body with a quiet placeholder under its title', () => {
    renderSurface('empty', 'Empty topic');
    expect(screen.getByRole('heading', { name: 'Empty topic' })).toBeInTheDocument();
    expect(screen.getByText('No content')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows a retryable failed state when body blob sync fails validation', () => {
    renderSurface('failed', 'Failed topic');
    expect(screen.getByText('Topic body could not be loaded.')).toBeInTheDocument();
    expect(screen.getByText('Reconnect this device to desktop to retry.')).toBeInTheDocument();
  });
});

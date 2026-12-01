import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { CURRENT_SYNC_PROTOCOL_DESCRIPTOR } from '../../lib/platform/syncProtocolContract';

import './CompanionShell.testSupport';

const useCompanionWorkspaceSync = vi.fn();
const useCompanionArticleSurface = vi.fn();
const useFloatingBarVisibility = vi.fn();
const RELEASE_GATE_TEST_TIMEOUT_MS = 30_000;

vi.mock('./useCompanionWorkspaceSync', () => ({
  useCompanionWorkspaceSync
}));

vi.mock('./useCompanionArticleSurface', () => ({
  useCompanionArticleSurface
}));

vi.mock('./useFloatingBarVisibility', () => ({
  useFloatingBarVisibility
}));

vi.mock('./CompanionReviewCard', () => ({
  CompanionReviewAnswer: () => <div data-testid="companion-review-answer" />,
  CompanionReviewCard: (props: { breadcrumbItems?: Array<{ label: string }> }) => (
    <div data-testid="companion-review-card">
      {(props.breadcrumbItems ?? []).map((item) => (
        <span key={item.label}>{item.label}</span>
      ))}
    </div>
  )
}));

vi.mock('@/features/pdf/components/SimplePdfDocument', () => ({
  SimplePdfDocument: () => <div>PDF original viewer</div>
}));

afterEach(() => {
  window.localStorage.clear();
});

type MockSurface = Record<string, unknown>;

function createSnapshot(): WorkspaceSnapshot {
  return {
    activeNodeId: 'topic-1',
    nodeOrder: ['topic-1'],
    nodesById: {
      'topic-1': {
        anchorLink: null,
        content: '# Readable article',
        createdAt: '2026-04-22T08:00:00.000Z',
        hideTitleHeading: false,
        id: 'topic-1',
        isTitleManual: false,
        kind: 'topic',
        parentNodeId: null,
        reading: null,
        reveal: null,
        review: null,
        title: 'Readable article',
        updatedAt: '2026-04-22T09:00:00.000Z'
      }
    },
    trashedNodeIds: [],
    untitledSequenceByParent: {}
  };
}

function mockFloatingBar() {
  const revealBar = vi.fn();
  useFloatingBarVisibility.mockReturnValue({
    handleContainerScroll: vi.fn(),
    handleTouchEnd: vi.fn(),
    handleTouchMove: vi.fn(),
    handleTouchStart: vi.fn(),
    isVisible: true,
    revealBar
  });
  return { revealBar };
}

function createPairingState(isPaired = true) {
  return {
    device_id: 'android-test-device',
    device_kind: 'android-capacitor',
    device_name: 'Android companion',
    is_paired: isPaired,
    negotiated_protocol_version: isPaired ? CURRENT_SYNC_PROTOCOL_DESCRIPTOR.version : undefined,
    paired_at: isPaired ? '2026-04-22T09:00:00.000Z' : null,
    remote_protocol: isPaired ? CURRENT_SYNC_PROTOCOL_DESCRIPTOR : undefined,
    sync_usable: isPaired
  };
}

function mockWorkspaceSync(args: {
  isPaired?: boolean;
  snapshot?: WorkspaceSnapshot | null;
  syncOnboardingStatus?: 'accepted' | 'completed' | 'dismissed' | 'pending';
} = {}) {
  const snapshot = args.snapshot === undefined ? createSnapshot() : args.snapshot;
  useCompanionWorkspaceSync.mockReturnValue({
    bootstrapState: {
      booted_at: '2026-04-22T09:05:00.000Z',
      database_path: 'foliole-companion-preview.db',
      database_ready: true,
      device_id: 'android-test-device',
      runtime_kind: 'android-capacitor'
    },
    checkDesktop: vi.fn(),
    clearError: vi.fn(),
    completePairing: vi.fn(),
    desktopDiscoveries: [],
    desktopDiscovery: null,
    error: null,
    isWorkspaceSyncStateReady: true,
    syncParticipation: { participating: true },
    syncGroupDiscoveries: [],
    pendingJoinRequest: null,
    joinStatus: 'idle',
    manualSyncAction: null,
    syncConflictCount: 0,
    syncProgress: null,
    cancelJoin: vi.fn(),
    discoverSyncGroups: vi.fn(),
    leaveSyncGroup: vi.fn(),
    requestSyncGroupJoin: vi.fn(),
    pairingRequest: null,
    pairingState: createPairingState(args.isPaired ?? true),
    pairingStatus: 'idle',
    pullFromDesktop: vi.fn(),
    readableArticle: null,
    removeRememberedTarget: vi.fn(),
    refreshAfterMutation: vi.fn(),
    saveEndpoint: vi.fn(),
    saveSyncOnboardingStatus: vi.fn(),
    state: {
      endpoint_url: 'http://10.0.2.2:38641',
      last_synced_at: '2026-04-22T09:00:00.000Z',
      remembered_targets: ['http://10.0.2.2:38641'],
      sync_events: [],
      sync_onboarding_status: args.syncOnboardingStatus ?? 'completed',
      workspace_snapshot: snapshot
    },
    status: 'idle'
  });
}

async function renderShellWithSurface(surface: MockSurface) {
  const floatingBar = mockFloatingBar();
  mockWorkspaceSync();
  useCompanionArticleSurface.mockReturnValue(surface);
  const { CompanionShell } = await import('./CompanionShell');
  render(
    <CompanionShell
      bootstrapState={{
        booted_at: '2026-04-22T09:05:00.000Z',
        database_path: 'foliole-companion-preview.db',
        database_ready: true,
        device_id: 'android-test-device',
        runtime_kind: 'android-capacitor'
      }}
    />
  );
  return { floatingBar };
}

function createReviewEmptySurface() {
  const reviewSession = {
    currentCard: null,
    nextFsrsDueAt: '2026-04-23T05:55:34.233Z',
    nextReadingDueAt: '2026-04-23T05:52:15.743Z',
    queueNodeIds: [],
    scheduledFsrsCount: 9,
    scheduledReadingCount: 2,
    totalCount: 0
  };
  return {
    activeAction: 'review',
    browsedFolder: null,
    effectiveReviewSession: reviewSession,
    handleGradeReview: vi.fn(),
    handleReadReviewTopic: vi.fn(),
    handlePostponeReviewTopic: vi.fn(),
    handleDismissReviewTopic: vi.fn(),
    handleSelectBrowseNode: vi.fn(),
    handleRevealAnswer: vi.fn(),
    handleSelectRecentArticle: vi.fn(),
    handleTabAction: vi.fn(),
    isAnswerRevealed: false,
    isSubmittingGrade: false,
    isSubmittingReadingAction: false,
    readableArticle: {
      content: '# Readable article',
      nodeId: 'topic-1',
      title: 'Readable article'
    },
    recentArticles: [],
    readingError: null,
    reviewError: null,
    reviewSession,
    selectedBrowseNodeId: null
  };
}

describe('CompanionShell review surfaces', () => {
  it('opens settings from the settings action before entering sync details', { meta: { calibratedMs: RELEASE_GATE_TEST_TIMEOUT_MS } }, async () => {
    await renderShellWithSurface({
      ...createReviewEmptySurface(),
      activeAction: 'more'
    });

    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sync' })).toBeInTheDocument();
    expect(screen.queryByText('Device')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Local attachments' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Appearance/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Test tools' })).not.toBeInTheDocument();
    expect(screen.queryByText('Connected')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sync' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Sync' })).toBeInTheDocument();
    expect(screen.getByText('Connect to a Sync Group')).toBeInTheDocument();
    expect(screen.getByTestId('companion-sync-discover')).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: 'Sync now' }).filter(button => !button.closest('header, [role="banner"]'))).toHaveLength(0);
    const settingsButtons = screen.getAllByRole('button', { name: 'Settings' });
    expect(settingsButtons).toHaveLength(2);
    expect(settingsButtons.some((button) => button.getAttribute('aria-current') === 'page')).toBe(true);
  });

  it('hides Tabs settings while showing Directory as the default first tab', { meta: { calibratedMs: RELEASE_GATE_TEST_TIMEOUT_MS } }, async () => {
    const surface = { ...createReviewEmptySurface(), activeAction: 'more' };
    await renderShellWithSurface(surface);

    expect(screen.queryByRole('button', { name: /Choose bottom tabs/ })).not.toBeInTheDocument();
    const bottomBar = screen.getByTestId('companion-bottom-tab-bar');
    expect(within(bottomBar).getByRole('button', { name: 'Directory' })).toBeInTheDocument();
    fireEvent.click(within(bottomBar).getByRole('button', { name: 'Directory' }));
    expect(surface.handleTabAction).toHaveBeenCalledWith('recent');
    expect(JSON.parse(window.localStorage.getItem('foliole-companion-tabs-config') ?? '{}')).toEqual({
      orderedTabIds: ['shortcut', 'browse', 'learn', 'search', 'settings'],
      shortcut: { destinationId: 'directory', enabled: true }
    });
  });

  it('keeps manual sync out of the top bar and inside the browse page menu', { meta: { calibratedMs: RELEASE_GATE_TEST_TIMEOUT_MS } }, async () => {
    await renderShellWithSurface({ ...createReviewEmptySurface(), activeAction: 'recent', setBrowseSortDirection: vi.fn(), setBrowseSortKey: vi.fn() });

    expect(screen.queryByRole('button', { name: 'Sync now' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getByRole('button', { name: 'Sync' })).toBeInTheDocument();
  });

});

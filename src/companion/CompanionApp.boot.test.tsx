import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const useCompanionBootstrap = vi.fn();
const useCompanionWorkspaceSync = vi.fn();
const syncGroupStore = vi.hoisted(() => ({
  loadCompanionSyncGroup: vi.fn(async () => null)
}));
const syncParticipation = vi.hoisted(() => ({
  lifecycle_active: true,
  participating: true,
  sync_enabled: true,
  sync_paused: false
}));
const syncGroupProvider = vi.hoisted(() => ({
  getCompanionSyncParticipationSnapshot: vi.fn(() => syncParticipation),
  loadCompanionSyncGroupProviderState: vi.fn(async () => ({
    pending_requests: [],
    sync_enabled: true,
    sync_paused: false
  })),
  loadCompanionSyncParticipationState: vi.fn(async () => syncParticipation),
  reconcileCompanionSyncGroupProvider: vi.fn(async () => undefined),
  subscribeCompanionSyncParticipation: vi.fn(() => () => undefined),
  setCompanionSyncEnabled: vi.fn(async () => undefined),
  setCompanionSyncPaused: vi.fn(async () => undefined)
}));

vi.setConfig({ testTimeout: 30_000 });

vi.mock('./useCompanionBootstrap', () => ({
  useCompanionBootstrap
}));

vi.mock('./useCompanionWorkspaceSync', () => ({
  useCompanionWorkspaceSync
}));

vi.mock('../shared/platform/companion/sync/syncGroupProvider', () => syncGroupProvider);
vi.mock('../shared/platform/companion/sync/syncGroupStore', () => syncGroupStore);
vi.mock('../shared/platform/companionWorkspaceRuntimeRepository', async (importOriginal) => ({
  ...await importOriginal<typeof import('../shared/platform/companionWorkspaceRuntimeRepository')>(),
  isNativeCompanionSyncGroupRuntime: () => false,
  isNativeCompanionSyncGroupStoreRuntime: () => true,
  isNativeCompanionSyncParticipationRuntime: () => true
}));

vi.mock('@/features/pdf/components/SimplePdfDocument', () => ({
  SimplePdfDocument: () => <div>PDF original viewer</div>
}));

function mockCompanionWorkspaceSync(runtimeKind: 'android-capacitor' | 'ios-capacitor' = 'android-capacitor') {
  useCompanionWorkspaceSync.mockReturnValue({
    bootstrapState: {
      booted_at: '2026-04-22T02:00:00.000Z',
      database_path: '/data/user/0/com.campfirium.foliole.android/databases/foliole-companionSQLite.db',
      database_ready: true,
      device_id: 'android-test-device',
      runtime_kind: runtimeKind
    },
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
    checkDesktop: vi.fn(),
    clearError: vi.fn(),
    completePairing: vi.fn(),
    desktopDiscoveries: [],
    desktopDiscovery: null,
    error: null,
    pairingRequest: null,
    pairingState: {
      device_id: null,
      device_kind: null,
      device_name: null,
      is_paired: false,
      paired_at: null,
    },
    pairingStatus: 'idle',
    pullFromDesktop: vi.fn(),
    openReadableArticle: vi.fn().mockResolvedValue(null),
    readableArticle: null,
    removeRememberedTarget: vi.fn(),
    refreshAfterMutation: vi.fn(),
    requestPairing: vi.fn(),
    saveEndpoint: vi.fn(),
    saveSyncOnboardingStatus: vi.fn(),
    state: {
      endpoint_url: null,
      last_synced_at: null,
      remembered_targets: [],
      sync_events: [],
      sync_onboarding_status: 'dismissed',
      workspace_snapshot: null
    },
    status: 'idle'
  });
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

beforeEach(() => {
  cleanup();
  useCompanionBootstrap.mockReset();
  useCompanionWorkspaceSync.mockReset();
  syncGroupStore.loadCompanionSyncGroup.mockClear();
  Object.values(syncGroupProvider).forEach((mock) => mock.mockClear());
  mockCompanionWorkspaceSync();
});

describe('CompanionApp bootstrap progress', () => {
  it('shows a booting state before the native bootstrap resolves', { meta: { calibratedMs: 30_000 } }, async () => {
    useCompanionBootstrap.mockReturnValue({ status: 'booting' });
    const { CompanionApp } = await import('./CompanionApp');

    vi.useFakeTimers();
    const { container, unmount } = render(<CompanionApp />);
    expect(container.textContent).toBe('');
    expect(container.querySelector('.animate-spin')).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(container.textContent).toBe('');
    expect(container.querySelector('.animate-spin')).not.toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(1700));
    expect(screen.getByText('Starting Foliole')).toBeInTheDocument();
    unmount();
    // jsdom schedules its own 16 ms rendering update after DOM changes; let it run before counting app timers.
    vi.advanceTimersByTime(20);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([100, 2500])('opens the app immediately when bootstrap finishes at %dms', async (duration) => {
    useCompanionBootstrap.mockReturnValue({ status: 'booting' });
    const { CompanionApp } = await import('./CompanionApp');
    vi.useFakeTimers();
    const { container, rerender } = render(<CompanionApp />);
    await act(() => vi.advanceTimersByTimeAsync(duration));
    useCompanionBootstrap.mockReturnValue({ status: 'ready', state: useCompanionWorkspaceSync().bootstrapState });
    rerender(<CompanionApp />);
    expect(container.querySelector('[data-startup-loading-phase]')).toBeNull();
    expect(screen.getByTestId('companion-bottom-tab-bar')).toBeInTheDocument();
  });

  it('replaces the spinner immediately if startup fails', async () => {
    useCompanionBootstrap.mockReturnValue({ status: 'booting' });
    const { CompanionApp } = await import('./CompanionApp');
    vi.useFakeTimers();
    const { container, rerender } = render(<CompanionApp />);
    await act(() => vi.advanceTimersByTimeAsync(800));
    useCompanionBootstrap.mockReturnValue({ status: 'failed', message: 'Library unavailable' });
    rerender(<CompanionApp />);
    expect(screen.getByRole('alert')).toHaveTextContent('Library unavailable');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(container.querySelector('[data-startup-loading-phase]')).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(2500));
    expect(screen.queryByText('Starting Foliole')).not.toBeInTheDocument();
  });

  it('shows a failure state when bootstrap rejects', async () => {
    useCompanionBootstrap.mockReturnValue({
      status: 'failed',
      message: 'Native companion bootstrap returned an invalid payload.'
    });
    const { CompanionApp } = await import('./CompanionApp');

    render(<CompanionApp />);

    expect(screen.getByText('Companion bootstrap failed')).toBeInTheDocument();
    expect(screen.getByText('Failed module: Companion bootstrap')).toBeInTheDocument();
    expect(screen.getByText('Native companion bootstrap returned an invalid payload.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

describe('CompanionApp unfinished backup restore', () => {
  it('explains an unfinished backup restore without internal codes', async () => {
    useCompanionBootstrap.mockReturnValue({ status: 'failed', message: 'restore_swap_unfinished' });
    const { CompanionApp } = await import('./CompanionApp');

    render(<CompanionApp />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Backup restore not completed');
    expect(alert).toHaveTextContent('Make sure this phone has enough free storage, then retry.');
    expect(alert).not.toHaveTextContent('restore_swap_unfinished');
    expect(alert).not.toHaveTextContent('Failed module');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

describe('CompanionApp ready hosts', () => {
  it('renders the article shell after Android bootstrap succeeds', async () => {
    useCompanionBootstrap.mockReturnValue({
      status: 'ready',
      state: {
        booted_at: '2026-04-22T02:00:00.000Z',
        database_path: '/data/user/0/com.campfirium.foliole.android/databases/foliole-companionSQLite.db',
        database_ready: true,
        device_id: 'android-test-device',
        runtime_kind: 'android-capacitor'
      }
    });
    const { CompanionApp } = await import('./CompanionApp');

    render(<CompanionApp />);

    const bottomBar = screen.getAllByTestId('companion-bottom-tab-bar').at(-1);
    if (!bottomBar) {
      throw new Error('Expected companion bottom tab bar to render');
    }
    expect(within(bottomBar).getByRole('button', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: /Sync/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sync' })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('companion-settings-sync'));
    expect(screen.getByTestId('companion-sync-toggle')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-sync-pause-toggle')).not.toBeInTheDocument();
  });

  it('renders the shared Sync Group surface after iOS bootstrap succeeds', async () => {
    mockCompanionWorkspaceSync('ios-capacitor');
    useCompanionBootstrap.mockReturnValue({
      status: 'ready',
      state: {
        booted_at: '2026-07-19T08:00:00.000Z',
        database_path: '/Library/CapacitorDatabase/foliole-companionSQLite.db',
        database_ready: true,
        device_id: 'ios-test-device',
        runtime_kind: 'ios-capacitor'
      }
    });
    const { CompanionApp } = await import('./CompanionApp');

    render(<CompanionApp />);

    const bottomBar = screen.getAllByTestId('companion-bottom-tab-bar').at(-1);
    if (!bottomBar) {
      throw new Error('Expected companion bottom tab bar to render');
    }
    expect(within(bottomBar).getByRole('button', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: /Sync/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sync' })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('companion-settings-sync'));
    expect(screen.getByTestId('companion-sync-toggle')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-sync-pause-toggle')).not.toBeInTheDocument();
    await vi.waitFor(() => expect(syncGroupStore.loadCompanionSyncGroup).toHaveBeenCalled());
    await vi.waitFor(() => expect(syncGroupProvider.loadCompanionSyncParticipationState).toHaveBeenCalled());
    expect(syncGroupProvider.reconcileCompanionSyncGroupProvider).not.toHaveBeenCalled();
    expect(useCompanionWorkspaceSync).toHaveBeenCalledWith(expect.objectContaining({ runtime_kind: 'ios-capacitor' }));
  });

});

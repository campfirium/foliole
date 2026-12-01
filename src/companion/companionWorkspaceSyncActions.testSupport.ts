import { vi } from 'vitest';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import type { NativeCompanionWorkspaceSyncState } from '../../lib/platform/nativeCompanionSyncContract';
import type { CompanionWorkspaceSyncTarget } from '../shared/platform/companion/network/companionWorkspaceEndpoint';
import type { CompanionDesktopSyncResult } from '../shared/platform/companionDesktopSyncObjects';

import { createWorkspaceSnapshotActions } from './companionWorkspaceSyncActions';

const syncObjectsMock = vi.hoisted(() => ({
  loadCompanionSyncNodeConflicts: vi.fn(async () => []),
  syncCompanionObjectsFromDesktop: vi.fn()
}));

const workspaceSyncMock = vi.hoisted(() => ({
  bindCompanionWorkspaceSyncTarget: vi.fn(async () => undefined),
  loadCompanionReadableArticle: vi.fn(async () => null),
  loadCompanionWorkspaceSyncState: vi.fn(),
  loadCompanionWorkspaceDisplayState: vi.fn(),

  recordCompanionWorkspaceSyncEvent: vi.fn(),
  removeCompanionWorkspaceSyncRememberedTarget: vi.fn(),
  resolveReachableCompanionWorkspaceSyncEndpoints: vi.fn(
    async (endpointUrl: string): Promise<CompanionWorkspaceSyncTarget[]> => [{ endpointUrl }]
  ),
  saveCompanionSyncOnboardingStatus: vi.fn(),
  saveCompanionWorkspaceSyncEndpoint: vi.fn()
}));
const workspaceRepositoryMock = vi.hoisted(() => ({ refreshCompanionWorkspaceAfterMutation: vi.fn(), refreshCompanionWorkspaceAfterSync: vi.fn() }));
vi.mock('../shared/platform/companion/companionWorkspaceRepository', () => workspaceRepositoryMock);

const memberStateMock = vi.hoisted(() => ({
  exchangeCompanionSyncGroupMemberState: vi.fn(async () => ({
    localExited: false, peerRemoved: false
  }))
}));

vi.mock('../shared/platform/companionDesktopSyncObjects', () => syncObjectsMock);
vi.mock('../shared/platform/companionSyncObjects', () => ({
  loadCompanionSyncNodeConflicts: syncObjectsMock.loadCompanionSyncNodeConflicts
}));
vi.mock('../shared/platform/companionWorkspaceSync', () => workspaceSyncMock);
vi.mock('../shared/platform/companion/network/companionSyncGroupMemberState', () => memberStateMock);
vi.mock('../shared/platform/companionWorkspaceRuntimeRepository', () => ({
  beginNativeCompanionSyncRun: vi.fn(async (reason: string, runId: string) => ({
    reason, run_id: runId, runtime: 'android'
  }))
}));

export function createSnapshot(nodeId = 'topic-1'): WorkspaceSnapshot {
  return {
    activeNodeId: nodeId,
    nodeOrder: [nodeId],
    nodesById: {
      [nodeId]: {
        anchorLink: null,
        content: '# Synced topic\n\nBody',
        createdAt: '2026-04-25T09:00:00.000Z',
        hideTitleHeading: false,
        id: nodeId,
        isTitleManual: false,
        kind: 'topic',
        parentNodeId: null,
        reading: null,
        reveal: null,
        review: null,
        title: 'Synced topic',
        updatedAt: '2026-04-25T09:05:00.000Z'
      }
    },
    trashedNodeIds: [],
    untitledSequenceByParent: {}
  };
}

export function createSyncState(
  overrides: Partial<NativeCompanionWorkspaceSyncState> = {}
): NativeCompanionWorkspaceSyncState {
  return {
    endpoint_url: 'http://10.0.2.2:38641',
    last_synced_at: null,
    remembered_targets: ['http://10.0.2.2:38641'],
    sync_events: [],
    sync_onboarding_status: 'completed',
    workspace_snapshot: createSnapshot(),
    ...overrides
  };
}

export function createSyncResult(): CompanionDesktopSyncResult {
  return {
    appliedNodeIds: [],
    appliedObjectIds: [],
    appliedPackBlobCount: 0,
    appliedPackObjectCount: 0,
    appliedReviewOpIds: [],
    attachmentResourceError: null,
    changedObjectIds: [],
    localDirtyCount: 0,
    pendingAckCount: 0,
    pushConflictCount: 0,
    pushedNodeIds: [],
    pushedObjectIds: [],
    pushedReviewOpIds: [],
    pushError: null,
    pushIssueCount: 0,
    pushRejectedCount: 0,
    remainingAttachmentResourceBytes: 0,
    remainingAttachmentResourceCount: 0,
    remainingFailedAttachmentResourceBytes: 0,
    remainingFailedAttachmentResourceCount: 0,
    remainingStructureChangeCount: 0,
    requestedObjectIds: [],
    transferredAttachmentCount: 0,
  };
}

export function createActions() {
  const callbacks = {
    setError: vi.fn(),
    setManualSyncAction: vi.fn(),
    setSyncConflictCount: vi.fn(),
    setState: vi.fn(),
    setSyncProgress: vi.fn(),
    setStatus: vi.fn()
  };
  return {
    actions: createWorkspaceSnapshotActions({ ...callbacks, state: createSyncState() }),
    callbacks
  };
}

export function getSyncObjectsMock() {
  return syncObjectsMock;
}

export function getWorkspaceSyncMock() {
  return workspaceSyncMock;
}

export function resetSyncActionMocks() {
  vi.resetAllMocks();
  workspaceSyncMock.recordCompanionWorkspaceSyncEvent.mockResolvedValue(createSyncState());
  workspaceSyncMock.loadCompanionWorkspaceSyncState.mockResolvedValue(createSyncState());
  workspaceSyncMock.loadCompanionWorkspaceDisplayState.mockResolvedValue(createSyncState());
  workspaceSyncMock.resolveReachableCompanionWorkspaceSyncEndpoints.mockImplementation(
    async (endpointUrl: string) => [{ endpointUrl }]
  );
  workspaceSyncMock.saveCompanionWorkspaceSyncEndpoint.mockResolvedValue(createSyncState());
}

export function getWorkspaceRepositoryMock() { return workspaceRepositoryMock; }

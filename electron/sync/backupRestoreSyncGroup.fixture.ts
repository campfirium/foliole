import { promises as fs } from 'node:fs';

import { finishRequestSyncPerformance, startRequestSyncPerformance } from '../../lib/core/sync/requestSyncPerformance.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { createSyncGroupDeviceIdentity, devicePathFlavorFromCanonicalLibraryPath,
  type SyncGroupDeviceIdentity } from '../../lib/platform/syncGroupUnifiedContract.js';
import { createApplicationDatabaseBackup, restoreApplicationDatabaseBackup } from '../database/backupRestore.js';
import { loadBackupRestorePendingSync, saveBackupRestorePendingSync } from '../database/backupRestorePendingSync.js';
import { inspectBackupRestoreSync } from '../database/backupRestoreSyncPreview.js';
import { finishLocalOnlyBackupRestore } from '../database/backupRestoreSyncSelection.js';
import { loadBackupSettings, resolveManagedBackupDirectory } from '../database/backupSettings.js';
import { closeDatabaseConnection, openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { upsertNodeSnapshot } from '../database/nodeMutations.js';
import { flushDirtyNodeSyncVersions } from '../database/nodeSyncVersions.js';
import { captureBackupRestoreHostSettings } from '../database/syncGroupBackupRestore.js';
import { loadDesktopSyncGroupMemberState, initiateDesktopSyncGroupDeviceRemoval } from '../database/syncGroupMemberStateStore.js';
import { loadDesktopSyncGroupRestoreState } from '../database/syncGroupRestoreState.js';
import { createDesktopSyncGroup, loadDesktopSyncGroup, registerSyncGroupDevice, leaveDesktopSyncGroupDevice } from '../database/syncGroupStore.js';
import { loadWorkspaceSnapshot } from '../database/workspaceSnapshot.js';
import { loadDesktopDeviceIdentity } from '../deviceAnchorStore.js';
import { startKeepImportMonitor, refreshKeepImportMonitorFromSettings, stopKeepImportMonitor } from '../import/keepImportMonitorRuntime.js';
import { handleSyncGroupCommand } from '../ipc/syncGroupCommands.js';

import { windowEvents } from './backupRestoreSyncGroup.electron.fixture.js';
import { appendRestoreFacts, deletePausedNode, restoreFactsSnapshot, safetySnapshotFacts } from './backupRestoreSyncGroup.facts.fixture.js';
import { completeJoinAcrossTransactionHandoff, completeJoinWhileDataWaits, postJoinDuringTransaction } from './contendedJoin.fixture.js';
import { awaitSyncIdle, holdSyncRound, reopenAfterSyncStops, runWithHeldSyncRound, startContendedSync } from './contendedSync.fixture.js';
import { resumeDesktopCompanionSync, enableDesktopCompanionSync } from './desktopCompanionSyncParticipation.js';
import { loadDesktopCompanionSyncParticipation } from './desktopCompanionSyncPreference.js';
import { runDesktopFramedSyncEditCommand } from './desktopFramedSyncEdit.fixture.js';
import { loadDesktopSyncActivity } from './desktopSyncActivityStore.js';
import { runDesktopSyncCoordinator } from './desktopSyncCoordinator.js';
import { completeDesktopSyncGroupJoin } from './desktopSyncGroupJoin.js';
import { saveDesktopSyncGroupCandidates } from './desktopSyncGroupJoinState.js';
import { exchangeDesktopSyncGroupMemberState, publishDesktopSyncGroupMemberState } from './desktopSyncGroupMemberState.js';
import { desktopSyncPeerRoundOwner } from './desktopSyncPeerRoundOwner.js';
import { createWorkspaceSyncHttpServer, stopLanWorkspaceSyncServer } from './lanWorkspaceSyncServer.js';
import { preserveWithConcurrentTransaction } from './preserveDesktopGroupRestore.fixture.js';
import { runReadwiseTakeoverFixture } from './readwiseTakeover.fixture.js';
import { runResourceConcurrencyFixture } from './resourceAvailabilityConcurrency.fixture.js';
import { runSessionSwitchFixture } from './sessionSwitchSync.fixture.js';
import { runWatchedSettingsFixture } from './watchedSettingsSync.fixture.js';

let server: ReturnType<typeof createWorkspaceSyncHttpServer> | null = null;
let origin = '';
async function initializeGroup(args: Record<string, unknown>) {
  initializeDatabase(undefined, { rebindMemberIdentity: true });
  const groupId = String(args.groupId);
  const { identity } = await loadDesktopDeviceIdentity({ groupId, libraryPath: openDatabaseConnection().dbPath });
  if (!createDesktopSyncGroup({ device: identity, deviceName: String(args.name), platform: 'darwin',
    workgroupKey: Buffer.alloc(32, 7).toString('base64url') }).devices.some(device => device.device_identity_key === identity.identity_key)) {
    throw new Error('fixture_member_identity_not_rebound');
  }
  if (!server) {
    server = createWorkspaceSyncHttpServer({ appVersion: '0.7.14', deviceId: identity.identity_key });
    await new Promise<void>((resolve) => server!.listen(Number(args.port ?? 0), '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('test server address missing');
    origin = `http://127.0.0.1:${address.port}`;
  }
  return { origin, identity: identity.identity_key, database: openDatabaseConnection().dbPath, device: identity, backupDirectory: resolveManagedBackupDirectory(loadBackupSettings()) };
}
function seed(args: Record<string, unknown>, flush = true) {
  const body = args.id ? String(args.content) : `${String(args.content)}\n![Restore image](asset://9fb389cdb800b9b838af19935ce1615574a0e4d43f7c9b2786560ee9dba67322.png)`;
  upsertNodeSnapshot({ nodeId: String(args.id ?? 'topic'), kind: 'topic', title: String(args.content),
    content: body, parentNodeId: args.parentId ? String(args.parentId) : null, position: 0, anchorLink: null, reveal: null,
    isTitleManual: true, createdAt: '2026-10-01T00:00:00.000Z', updatedAt: new Date().toISOString() });
  if (flush) flushDirtyNodeSyncVersions();
}
function seedBatch(args: Record<string, unknown>) {
  const nodes = args.nodes as Array<Record<string, unknown>> | undefined;
  openDatabaseConnection().driver.transaction(() => {
    for (const node of nodes ?? Array.from({ length: 40 }, (_, index) => ({
      id: `batch-${index}`, content: `Batch ${index}`
    }))) seed(node, false);
    flushDirtyNodeSyncVersions();
  });
  return null;
}
function snapshot() {
  const driver = openDatabaseConnection().driver;
  return { pending: loadBackupRestorePendingSync(), participation: loadDesktopCompanionSyncParticipation(),
    group: loadDesktopSyncGroup()?.group_id, library: loadWorkspaceSnapshot({ includeBody: true })!,
    versions: driver.queryAll('SELECT version_id, body_text FROM node_sync_versions ORDER BY version_id'),
    restore: loadDesktopSyncGroup() ? loadDesktopSyncGroupRestoreState(driver, loadDesktopSyncGroup()!.group_id) : null };
}
async function runJoinFixture(action: string, args: Record<string, unknown>) {
  if (action === 'startImportMonitor') {
    await startKeepImportMonitor();
    return null;
  }
  if (action === 'refreshImportMonitor') {
    await refreshKeepImportMonitorFromSettings();
    return null;
  }
  if (action === 'initLocal') {
    initializeDatabase();
    const driver = openDatabaseConnection().driver;
    finishLocalOnlyBackupRestore(driver, captureBackupRestoreHostSettings(driver));
    if (args.enabled) await enableDesktopCompanionSync({ appVersion: '0.7.14', deviceId: 'unavailable' });
    return snapshot();
  }
  if (action === 'pendingRestore') {
    saveBackupRestorePendingSync(openDatabaseConnection().driver, args.pending ? {
      groupId: String(args.groupId), restoreId: 'restore-pending', restoredAt: new Date().toISOString()
    } : null);
    return snapshot();
  }
  if (action === 'joinRequest') {
    const discovery = await fetch(`${String(args.origin)}/companion/discovery`).then((response) => response.json());
    saveDesktopSyncGroupCandidates([{ ...discovery, endpoint_url: String(args.origin) }]);
    return handleSyncGroupCommand(NATIVE_COMMANDS.requestSyncGroupJoin, { endpoint_url: args.origin, locale: 'en', mode: args.mode });
  }
  if (action === 'joinAccept' || action === 'joinReject') {
    return handleSyncGroupCommand(action === 'joinAccept' ? NATIVE_COMMANDS.acceptSyncGroupJoinRequest :
      NATIVE_COMMANDS.rejectSyncGroupJoinRequest, { request_id: args.requestId });
  }
  if (action === 'joinInterrupt') return completeDesktopSyncGroupJoin({
    onMembershipCommitted() { throw new Error('test_join_interrupted_after_membership'); }
  });
  if (action === 'joinComplete') return handleSyncGroupCommand(NATIVE_COMMANDS.completeSyncGroupJoin, {});
  if (action === 'joinCompleteAcrossTransactionHandoff') return completeJoinAcrossTransactionHandoff(completeDesktopSyncGroupJoin);
  if (action === 'postJoinDuringTransaction') return postJoinDuringTransaction(origin, args.input);
  if (action === 'joinWhileDataWaits') return completeJoinWhileDataWaits(async () => handleSyncGroupCommand(NATIVE_COMMANDS.completeSyncGroupJoin, {}));
  if (action === 'joinBusy') return completeJoinWithBusyRound();
  if (action === 'joinAwaitSyncIdle') return awaitSyncIdle();
  if (action === 'joinProviderEnable') {
    const result = await handleSyncGroupCommand(NATIVE_COMMANDS.enableCompanionSync, {});
    return result;
  }
  if (action === 'joinOverview') return handleSyncGroupCommand(NATIVE_COMMANDS.loadSyncGroupOverview, {});
  throw new Error('unknown join fixture action');
}

async function completeJoinWithBusyRound() {
  const lease = desktopSyncPeerRoundOwner().acquireOutbound('fixture-busy-peer', 'fixture-busy-round');
  if (!lease) throw new Error('fixture_busy_round_not_acquired');
  try { return await completeDesktopSyncGroupJoin(); }
  finally { lease.release(); }
}

async function restoreBackup(args: Record<string, unknown>, localOnly: boolean) {
  const preview = await inspectBackupRestoreSync(String(args.file));
  return restoreApplicationDatabaseBackup({ sourcePath: String(args.file),
    choice: { source: 'current', action: localOnly ? 'local' : args.pause ? 'pause' : 'overwrite', revision: preview.revision } });
}

async function runRemovalFixture(action: string, args: Record<string, unknown>) {
  if (action === 'pauseMember') return handleSyncGroupCommand(NATIVE_COMMANDS.pauseCompanionSync, {});
  if (action === 'departTo') {
    const group = loadDesktopSyncGroup()!;
    leaveDesktopSyncGroupDevice(group.local_device_identity_key);
    return publishDesktopSyncGroupMemberState({ endpoint_url: String(args.origin),
      group_id: group.group_id, local_device_id: group.local_device_identity_key,
      peer_device_id: String(args.identity), peer_device_name: 'Peer', peer_platform: 'darwin' },
    loadDesktopSyncGroupMemberState({ groupId: group.group_id, senderDeviceId: group.local_device_identity_key }));
  }
  if (action === 'memberState') return loadDesktopSyncGroupMemberState();
  if (action === 'removeMember') return initiateDesktopSyncGroupDeviceRemoval(String(args.identity));
  if (action === 'memberExchange') {
    const group = loadDesktopSyncGroup();
    if (!group) throw new Error('fixture_group_missing');
    return exchangeDesktopSyncGroupMemberState({ endpoint_url: String(args.origin),
      group_id: group.group_id, local_device_id: group.local_device_identity_key,
      peer_device_id: String(args.identity), peer_device_name: 'Peer', peer_platform: 'darwin' });
  }
  if (action === 'reopenMemberState') {
    closeDatabaseConnection(); initializeDatabase();
    return loadDesktopSyncGroupMemberState();
  }
  throw new Error('unknown removal fixture action');
}

async function run(action: string, args: Record<string, unknown>) {
  if (['initLocal', 'pendingRestore', 'joinRequest', 'joinAccept', 'joinReject', 'joinComplete',
    'joinProviderEnable', 'joinOverview', 'joinInterrupt', 'joinBusy', 'joinWhileDataWaits',
    'startImportMonitor', 'refreshImportMonitor', 'postJoinDuringTransaction', 'joinCompleteAcrossTransactionHandoff', 'joinAwaitSyncIdle'].includes(action)) {
    return runJoinFixture(action, args);
  }
  if (['pauseMember', 'departTo', 'memberState', 'removeMember', 'memberExchange', 'reopenMemberState'].includes(action)) {
    return runRemovalFixture(action, args);
  }
  if (action.startsWith('session')) return runSessionSwitchFixture(action, args);
  if (action === 'init') return initializeGroup(args);
  if (action === 'holdSyncRound') return holdSyncRound(args);
  if (action === 'startContendedSync') return startContendedSync(args);
  if (action === 'register') {
    for (const member of args.members as Array<{ device: SyncGroupDeviceIdentity; name: string }>) {
      registerSyncGroupDevice({ device: createSyncGroupDeviceIdentity({ device_anchor: member.device.device_anchor,
        group_id: member.device.group_id, library_path: member.device.canonical_library_path,
        path_flavor: devicePathFlavorFromCanonicalLibraryPath(member.device.canonical_library_path) }),
        deviceName: member.name, platform: 'darwin' });
    }
    return null;
  }
  if (action === 'seed') return runWithDatabaseConnectionOwner(() => seed(args));
  if (action === 'batch') return runWithDatabaseConnectionOwner(() => seedBatch(args));
  if (action === 'facts') return appendRestoreFacts();
  if (action === 'delete') return deletePausedNode(args.permanently === true, args.nodeIds as string[] | undefined);
  if (action === 'readFacts') return restoreFactsSnapshot();
  if (action === 'proofs') return openDatabaseConnection().driver.queryAll(
    `SELECT device_identity_key, library_epoch, proof_revision
     FROM node_version_device_revisions ORDER BY device_identity_key`
  );
  if (action === 'safety') return safetySnapshotFacts();
  if (action === 'backup') return createApplicationDatabaseBackup();
  if (action === 'leave') return handleSyncGroupCommand(NATIVE_COMMANDS.leaveSyncGroup, {});
  if (action === 'restoreLocal') return restoreBackup(args, true);
  if (action === 'sync') {
    const group = await runWithDatabaseConnectionOwner(() => loadDesktopSyncGroup()!);
    return runWithHeldSyncRound(args, () => runDesktopSyncCoordinator('manual', { endpoint_url: String(args.origin),
      group_id: group.group_id, local_device_id: group.local_device_identity_key,
      peer_device_id: String(args.identity), peer_device_name: 'Peer', peer_platform: 'darwin' }));
  }
  if (action === 'restore') return restoreBackup(args, false);
  if (action === 'resume') return resumeDesktopCompanionSync({ appVersion: '0.7.14',
    deviceId: loadDesktopSyncGroup()!.local_device_identity_key }, args.confirm ? loadBackupRestorePendingSync()?.restoreId : undefined);
  if (action === 'enable') return enableDesktopCompanionSync({ appVersion: '0.7.14',
    deviceId: loadDesktopSyncGroup()!.local_device_identity_key });
  if (action === 'windowEvents') return windowEvents.splice(0);
  if (action === 'preserveConcurrent') return preserveWithConcurrentTransaction(String(args.groupId));
  if (action === 'snapshot') return runWithDatabaseConnectionOwner(snapshot);
  if (action === 'syncActivity') return runWithDatabaseConnectionOwner(loadDesktopSyncActivity);
  if (action === 'reopen') return reopenAfterSyncStops().then(snapshot);
  if (action === 'close') {
    stopKeepImportMonitor();
    await stopLanWorkspaceSyncServer();
    await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
    closeDatabaseConnection();
    return null;
  }
  throw new Error('unknown test action');
}
async function runPerformanceFixture(action: string, args: Record<string, unknown>) {
  if (action === 'syncPerformanceStart') { startRequestSyncPerformance(); return null; }
  if (action !== 'syncPerformanceFinish') throw new Error('unknown performance fixture action');
  return finishRequestSyncPerformance(args.complete === true ? 'complete' : 'partial') ?? null;
}

process.on('message', (message: { id: number; action: string; args: Record<string, unknown> }) => {
  const handler = message.action.startsWith('syncPerformance') ? runPerformanceFixture
    : message.action.startsWith('readwise')
    ? (action: string, args: Record<string, unknown>) => runWithDatabaseConnectionOwner(() => runReadwiseTakeoverFixture(action, args))
    : message.action === 'local_content_edit'
    ? (action: string, args: Record<string, unknown>) => runWithDatabaseConnectionOwner(() => runDesktopFramedSyncEditCommand(action, args))
    : message.action.startsWith('watched')
      ? (action: string, args: Record<string, unknown>) => runWithDatabaseConnectionOwner(() => runWatchedSettingsFixture(action, args))
      : message.action.startsWith('resource') ? runResourceConcurrencyFixture : run;
  const startedAt = Date.now();
  // Names an action that keeps running, so a hung test shows which step never settled.
  const slow = setInterval(() => {
    console.error(`[fixture-action] ${message.action} still running after ${Math.round((Date.now() - startedAt) / 1000)} s`);
  }, 30_000);
  void handler(message.action, message.args).finally(() => clearInterval(slow)).then(
    (result) => process.send?.({ id: message.id, result }),
    async (error: unknown) => {
      if (message.action === 'joinComplete') {
        const activity = await runWithDatabaseConnectionOwner(loadDesktopSyncActivity);
        console.error('[join-completion-failure]', JSON.stringify(activity.slice(0, 40)));
      }
      process.send?.({ id: message.id, error: error instanceof Error ? `${message.action}: ${error.stack}` : String(error) });
    }
  );
});
void fs.mkdir(process.env.FOLIOLE_ELECTRON_TEST_STATE_ROOT!, { recursive: true });

export type FixtureReply = ReturnType<typeof snapshot> & Awaited<ReturnType<typeof initializeGroup>> &
  Awaited<ReturnType<typeof createApplicationDatabaseBackup>> & Awaited<ReturnType<typeof restoreFactsSnapshot>>;

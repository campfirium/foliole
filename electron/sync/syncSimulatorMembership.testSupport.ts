// Joining, leaving and removing, through the production writes behind each: the provider registers the joiner and the
// joiner commits the join it chose; a computer announces that it leaves, a phone does not.
import { SYNC_GROUP_MERGE_CLOCK_MARGIN_MS, SYNC_GROUP_MERGE_LEDGER_SQL }
  from '../../lib/core/sync/syncGroupMerge.js';
import { isReadwiseUnconfiguredNotice, loadReadwiseJoinNotice }
  from '../../lib/core/sync/syncGroupMergeReadwiseTable.js';
import type { SyncGroupJoinMode } from '../../lib/platform/syncGroupJoinMode.js';
import { joinCompanionSyncGroup, leaveCompanionSyncGroupDevice }
  from '../../src/shared/platform/companion/sync/syncGroupStore.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { initiateDesktopSyncGroupDeviceRemoval, loadDesktopSyncGroupMemberState }
  from '../database/syncGroupMemberStateStore.js';
import { leaveDesktopSyncGroupDevice, registerSyncGroupDevice } from '../database/syncGroupStore.js';

import { commitDesktopSyncGroupJoin } from './desktopSyncGroupJoinCommit.js';
import { dropTopic } from './syncSimulatorAnchorOps.testSupport.js';
import { forgotDeletion } from './syncSimulatorHistory.testSupport.js';
import { applyState, onDevice, simIdentity, simMember } from './syncSimulatorMembers.testSupport.js';
import { isMember, type SimDevice, type SimWorld } from './syncSimulatorWorld.testSupport.js';

export const JOIN_MODES: SyncGroupJoinMode[] = ['merge', 'use-group', 'overwrite'];

/** What a device wrote apart and then permanently deleted there never reaches the group, which only gets added to. */
function dropDeletedApart(world: SimWorld, joiner: SimDevice) {
  const held = joiner.peer.sqlite.prepare('SELECT 1 FROM nodes WHERE id = ?');
  const deleted = new Set(world.writes.filter(write => write.kind === 'purge' && write.away === joiner
    && !held.get(write.nodeId)).map(write => write.nodeId));
  for (const write of world.writes) {
    if (write.away === joiner && write.kind !== 'purge' && deleted.has(write.nodeId)) write.discarded = true;
  }
}

/** A merging device adds back what it still holds once the group has forgotten that it was deleted. */
function allowForgottenDeletions(world: SimWorld, joiner: SimDevice, provider: SimDevice) {
  const held = joiner.peer.sqlite.prepare('SELECT 1 FROM nodes WHERE id = ?');
  for (const write of world.writes) {
    if (write.kind === 'purge' && forgotDeletion(world, provider, write.nodeId) && held.get(write.nodeId)) {
      write.discarded = true;
      write.imposed = true;
    }
  }
}

/**
 * Known defect: a device that merged in takes an overwrite published within the clock margin of its merge for an older
 * one and never applies it. Random steps join by overwrite only after that margin.
 */
function waitOutRecentMerges(world: SimWorld, joiner: SimDevice) {
  for (const member of world.members) {
    const ledger = member.peer.sqlite.prepare(SYNC_GROUP_MERGE_LEDGER_SQL).pluck().get() as string | undefined;
    if (!ledger) continue;
    const { committedAt } = JSON.parse(ledger) as { committedAt: string };
    world.waitPast(joiner, Date.parse(committedAt) + SYNC_GROUP_MERGE_CLOCK_MARGIN_MS);
  }
}

/**
 * Known defect: a phone dates the computer it joined through by its own clock and ignores a departure that looks
 * earlier than that. Random steps have a computer leave only after every such date.
 */
function waitPastPhoneJoinDates(world: SimWorld, computer: SimDevice) {
  for (const phone of world.members.filter(device => !device.desktop)) {
    const joinedAt = phone.peer.sqlite.prepare('SELECT joined_at FROM sync_group_devices WHERE device_identity_key = ?')
      .pluck().get(computer.peer.deviceId) as string | undefined;
    if (joinedAt) world.waitPast(computer, Date.parse(joinedAt));
  }
}

export async function join(world: SimWorld, joiner: SimDevice, provider: SimDevice, mode: SyncGroupJoinMode,
  { random = false } = {}) {
  if (random && mode === 'overwrite') waitOutRecentMerges(world, joiner);
  world.at(joiner);
  if (mode === 'merge') {
    dropDeletedApart(world, joiner);
    allowForgottenDeletions(world, joiner, provider);
  }
  world.log(joiner, `join through ${provider.id} (${mode})`);
  // The app shows its join screens, so nothing stays open for editing.
  await dropTopic(joiner);
  const platform = simMember(joiner.id).platform;
  await onDevice(provider, () => {
    registerSyncGroupDevice({ device: simIdentity(joiner.id), deviceName: joiner.id, platform });
  });
  // The approving device says whether the group ever set up Readwise, as the join response does.
  const notice = await loadReadwiseJoinNotice(createBetterSqliteDbPort(provider.peer.sqlite));
  // Only a merge asks. Production also renames Readwise content first, which these libraries have none of.
  const keepOwnReadwiseSetup = mode === 'merge' && notice !== null && isReadwiseUnconfiguredNotice(notice);
  const source = simMember(provider.id);
  const endpoint = `http://${provider.id}.local`;
  if (joiner.desktop) {
    await onDevice(joiner, () => commitDesktopSyncGroupJoin({ mode, locale: 'en', candidate: {
      endpoint_url: endpoint, provider_device_id: source.deviceId, provider_device_name: provider.id,
      provider_platform: source.platform } } as never,
    { display_name: 'Group', group_id: 'group', workgroup_key: 'secret' }, { keepOwnReadwiseSetup }));
  } else {
    await onDevice(joiner, () => joinCompanionSyncGroup({ mode, endpointUrl: endpoint, device: simIdentity(joiner.id),
      deviceName: joiner.id, displayName: 'Group', platform, workgroupKey: 'secret',
      provider: { device: simIdentity(provider.id), deviceName: provider.id, platform: source.platform } }));
  }
  // A library that replaces the group's brings back whatever it still holds.
  if (mode === 'overwrite' && joiner.desktop) {
    const held = joiner.peer.sqlite.prepare('SELECT 1 FROM nodes WHERE id = ?');
    for (const write of world.writes) {
      if (write.kind === 'state' && !joiner.known.has(write.id)) write.discarded = true;
      if (write.kind !== 'purge') continue;
      if (held.get(write.nodeId)) write.discarded = true;
      else if (write.origin === joiner) write.imposed = true;
    }
  }
}

export async function leave(world: SimWorld, device: SimDevice, { random = false } = {}) {
  if (random && device.desktop) waitPastPhoneJoinDates(world, device);
  world.at(device);
  world.log(device, 'leave the group');
  if (device.desktop) {
    const departure = await onDevice(device, () => {
      leaveDesktopSyncGroupDevice(device.peer.deviceId);
      return loadDesktopSyncGroupMemberState({ groupId: 'group', senderDeviceId: device.peer.deviceId });
    });
    for (const other of world.members.filter(entry => entry.desktop)) {
      // Publishing is best effort. A device that leaves straight after joining with the group's data brings a new
      // library epoch the others have not met, and they refuse the notice.
      await applyState(other, departure).catch((error: unknown) => {
        if (!(error instanceof Error) || error.message !== 'node_version_peer_restore_requires_rejoin') throw error;
        world.trace.push(`${other.id} refused the departure of ${device.id}`);
        world.leftSilently.add(device.id);
      });
    }
  } else {
    await onDevice(device, () => leaveCompanionSyncGroupDevice());
    world.leftSilently.add(device.id);
  }
  // Only computers can be told; a phone may keep listing a computer that left.
  if (device.desktop) world.leftByNotice.add(device.id);
  world.leaveBehind(device);
}

export async function remove(world: SimWorld, by: SimDevice, target: SimDevice) {
  world.at(by);
  world.log(by, `remove ${target.id}`);
  await onDevice(by, () => { initiateDesktopSyncGroupDeviceRemoval(target.peer.deviceId); });
}

/** One membership change the group currently allows. The first computer always stays, so joining stays possible. */
export async function randomMembershipChange(world: SimWorld) {
  const [anchor, ...others] = world.devices as [SimDevice, ...SimDevice[]];
  const outside = others.filter(device => !isMember(device));
  const inside = others.filter(device => isMember(device));
  const change = world.random.pick(['join', 'join', 'leave', 'remove']);
  if (change === 'join' && outside.length) {
    const providers = world.members.filter(device => device.desktop);
    const joiner = world.random.pick(outside);
    await randomJoin(world, joiner, world.random.pick(providers));
  } else if (change === 'leave' && inside.length) {
    await leave(world, world.random.pick(inside), { random: true });
  } else if (change === 'remove' && inside.length) {
    const target = world.random.pick(inside);
    // A computer can only remove a device it already lists.
    const by = world.members.filter(device => device.desktop && device !== target && device.peer.sqlite
      .prepare(`SELECT 1 FROM sync_group_devices WHERE device_identity_key = ? AND state = 'active'`)
      .get(target.peer.deviceId));
    if (by.length) await remove(world, world.random.pick(by), target);
  } else if (outside.length) {
    await randomJoin(world, world.random.pick(outside), anchor);
  }
}

async function randomJoin(world: SimWorld, joiner: SimDevice, provider: SimDevice) {
  world.leftSilently.delete(joiner.id);
  world.leftByNotice.delete(joiner.id);
  await join(world, joiner, provider, world.random.pick(JOIN_MODES), { random: true });
}

/** After the last rounds every member has finished joining or restoring, and lists the others. */
export function membershipProblems(world: SimWorld) {
  const problems: string[] = [];
  for (const device of world.members) {
    const rows = (sql: string) => device.peer.sqlite.prepare(sql).pluck().all() as string[];
    if (rows(`SELECT key FROM sync_group_metadata WHERE key IN ('sync_group_local_adoption', 'sync_group_overwrite_progress')`)
      .length) problems.push(`membership: ${device.id} never finished replacing its library`);
    if (rows('SELECT restore_id FROM sync_group_restore_events WHERE applied_at IS NULL').length) {
      problems.push(`membership: ${device.id} is still waiting for a restore`);
    }
    const listed = new Set(rows(`SELECT device_identity_key FROM sync_group_devices WHERE state = 'active'`));
    const silent = new Set(world.devices.filter(entry => world.leftSilently.has(entry.id) && !isMember(entry))
      .map(entry => entry.peer.deviceId));
    // A removal waits for every listed member to confirm it, so a phone that left without telling holds it back.
    // A removal in progress is not asked to confirm another one.
    const removing = new Set(rows(`SELECT target_device_identity_key FROM sync_group_removal_decisions
      WHERE superseded_at IS NULL`));
    const heldBack = (target: string) => {
      const confirmed = device.peer.sqlite.prepare(`SELECT confirmation.confirming_device_identity_key
        FROM sync_group_removal_decisions decision LEFT JOIN sync_group_removal_confirmations confirmation
          USING (group_id, decision_id)
        WHERE decision.target_device_identity_key = ? AND decision.completed_at IS NULL
          AND decision.superseded_at IS NULL`).pluck().all(target) as (string | null)[];
      const missing = [...listed].filter(id => id !== target && !removing.has(id) && !confirmed.includes(id));
      return confirmed.length > 0 && missing.length > 0 && missing.every(id => silent.has(id));
    };
    for (const other of world.devices) {
      if (isMember(other) && !listed.has(other.peer.deviceId)) {
        problems.push(`membership: ${device.id} does not know member ${other.id}`);
      }
      // A phone that leaves tells no one, so computers keep listing it until it expires.
      if (!isMember(other) && listed.has(other.peer.deviceId) && !world.leftSilently.has(other.id)
        && (device.desktop || !world.leftByNotice.has(other.id))
        && !heldBack(other.peer.deviceId)) {
        problems.push(`membership: ${device.id} still lists ${other.id}, which is out of the group`);
      }
    }
  }
  return problems;
}

import type Database from 'better-sqlite3';
import { afterEach, expect, it, vi } from 'vitest';

import { applyDesktopSyncGroupMemberState, initiateDesktopSyncGroupDeviceRemoval,
  loadDesktopSyncGroupMemberState } from './syncGroupMemberStateStore.js';
import { bindRejoinConnection, closeRejoinDatabases, daysAgo, deviceId, expectAccepted, group, identities, JOINER, joinerState, leave,
  PROVIDER, rejoin, send, stateOf, THIRD, use } from './syncGroupMergeRejoin.testSupport.js';
import { leaveDesktopSyncGroupDevice, registerSyncGroupDevice } from './syncGroupStore.js';

const connection = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('./connection.js', () => ({ openDatabaseConnection: () => connection.current }));
bindRejoinConnection(connection);

afterEach(() => { closeRejoinDatabases(); connection.current = null; });

type Members = [Database.Database, Database.Database, Database.Database];

function acceptedByProviderThenThird([provider, joiner, third]: Members) {
  expectAccepted(joiner, provider, PROVIDER);
  send(provider, PROVIDER, third);
  expectAccepted(joiner, third, THIRD);
}

/** The others kept completing rounds long after the joiner's last one. */
function letTheJoinerExpire(...members: Database.Database[]) {
  const coverage = JSON.stringify({ basis: '', cells: {
    [deviceId(PROVIDER)]: { [deviceId(THIRD)]: daysAgo(1), [deviceId(JOINER)]: daysAgo(150) },
    [deviceId(THIRD)]: { [deviceId(PROVIDER)]: daysAgo(1), [deviceId(JOINER)]: daysAgo(150) } } });
  for (const database of members) database.prepare(`INSERT OR REPLACE INTO sync_group_metadata
    (key, value, updated_at) VALUES ('sync_group_coverage:group-1', ?, 'now')`).run(coverage);
}

it('accepts a member again that left while the others never heard of it', () => {
  const members = group();
  leave(members[JOINER]);
  rejoin(members[JOINER], members[PROVIDER]);
  acceptedByProviderThenThird(members);
});

it('accepts a member again after both others saw it leave', () => {
  const members = group();
  leave(members[JOINER], members[PROVIDER], members[THIRD]);
  expect(joinerState(members[THIRD])).toBe('left');
  rejoin(members[JOINER], members[PROVIDER]);
  acceptedByProviderThenThird(members);
});

it('accepts it on a third device it reaches before the provider has passed anything on', () => {
  const [provider, joiner, third] = group();
  leave(joiner, provider, third);
  rejoin(joiner, provider);
  expectAccepted(joiner, third, THIRD);
});

it('accepts a member again that was removed from the group', () => {
  const members = group();
  const [provider, joiner, third] = members;
  use(provider);
  initiateDesktopSyncGroupDeviceRemoval(deviceId(JOINER));
  send(provider, PROVIDER, third);
  send(third, THIRD, provider);
  expect(send(provider, PROVIDER, joiner).localExited).toBe(true);
  rejoin(joiner, provider);
  acceptedByProviderThenThird(members);
});

it('accepts a member again that stayed away past the member expiry', () => {
  const members = group(daysAgo(200));
  const [provider, joiner, third] = members;
  leave(joiner, provider, third);
  letTheJoinerExpire(provider, third);
  rejoin(joiner, provider);
  acceptedByProviderThenThird(members);
});

it('judges an expired member by its new membership even where it was never seen leaving', () => {
  const [provider, joiner, third] = group(daysAgo(200));
  leave(joiner);
  letTheJoinerExpire(provider, third);
  rejoin(joiner, provider);
  expectAccepted(joiner, third, THIRD);
});

it.each(['was removed', 'left by itself'])('admits it on a third device after the provider %s', (how) => {
  const [provider, joiner, third] = group();
  leave(joiner, provider);
  rejoin(joiner, provider);
  expectAccepted(joiner, provider, PROVIDER);
  if (how === 'was removed') {
    // Removed before the third device ever met the rejoined member.
    use(third);
    initiateDesktopSyncGroupDeviceRemoval(deviceId(PROVIDER));
    send(third, THIRD, joiner);
  } else {
    use(provider);
    leaveDesktopSyncGroupDevice(deviceId(PROVIDER));
    const departed = loadDesktopSyncGroupMemberState({ groupId: 'group-1', senderDeviceId: deviceId(PROVIDER) });
    for (const peer of [joiner, third]) {
      use(peer);
      applyDesktopSyncGroupMemberState(departed, deviceId(PROVIDER));
    }
  }
  expectAccepted(joiner, third, THIRD);
});

it('ignores reports made before the member joined again', () => {
  const [provider, joiner, third] = group();
  const departed = leave(joiner, provider);
  const staleProvider = stateOf(provider);
  rejoin(joiner, provider);
  expectAccepted(joiner, third, THIRD);
  use(third);
  applyDesktopSyncGroupMemberState(departed, deviceId(JOINER));
  expect(joinerState(third)).toBe('active');
  applyDesktopSyncGroupMemberState(staleProvider, deviceId(PROVIDER));
  expect(joinerState(third)).toBe('active');
});

it('settles through repeated leaving and rejoining without reviving a departed member', () => {
  const members = group();
  const [provider, joiner, third] = members;
  for (const epoch of ['merge-1', 'merge-2', 'merge-3']) {
    leave(joiner, provider, third);
    rejoin(joiner, provider, epoch);
    acceptedByProviderThenThird(members);
    send(third, THIRD, provider);
  }
  const whileMember = stateOf(provider);
  leave(joiner, third);
  expect(joinerState(third)).toBe('left');
  // The provider never heard of this departure; its older view must not bring the member back.
  use(third);
  applyDesktopSyncGroupMemberState(whileMember, deviceId(PROVIDER));
  expect(joinerState(third)).toBe('left');
});

it('accepts a member again that a third device had removed without the provider hearing of it', () => {
  const members = group();
  const [provider, joiner, third] = members;
  use(third);
  initiateDesktopSyncGroupDeviceRemoval(deviceId(JOINER));
  expect(send(third, THIRD, joiner).localExited).toBe(true);
  rejoin(joiner, provider);
  expect(send(joiner, JOINER, provider).localExited).toBe(false);
  acceptedByProviderThenThird(members);
});

it('keeps a departed member departed while it is only approved, not joined', () => {
  const [provider, joiner, third] = group();
  leave(joiner, provider, third);
  use(provider);
  registerSyncGroupDevice({ device: identities[JOINER]!, deviceName: '1', platform: 'desktop' });
  send(provider, PROVIDER, third);
  expect(joinerState(third)).toBe('left');
});

/** The device that dated this row ran ahead of the member's own clock. */
const dateAhead = (database: Database.Database) => database
  .prepare('UPDATE sync_group_devices SET joined_at = ? WHERE device_identity_key = ?')
  .run(daysAgo(0.5), deviceId(JOINER));

it('hears a departure from a member whose stored date came from a faster clock', () => {
  const [provider, joiner, third] = group();
  dateAhead(provider);
  dateAhead(third);
  const departed = leave(joiner);
  departed.devices.find((device) => device.device_identity_key === deviceId(JOINER))!.left_at = daysAgo(0);
  use(provider);
  applyDesktopSyncGroupMemberState(departed, deviceId(JOINER));
  expect(joinerState(provider)).toBe('left');
  send(provider, PROVIDER, third);
  expect(joinerState(third)).toBe('left');
});

it('takes a membership date only from the member itself', () => {
  const [provider, , third] = group(daysAgo(200));
  dateAhead(provider);
  const dated = () => third.prepare('SELECT joined_at FROM sync_group_devices WHERE device_identity_key = ?')
    .pluck().get(deviceId(JOINER)) as string;
  const before = dated();
  send(provider, PROVIDER, third);
  expect(dated()).toBe(before);
});

// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

import { syncWireDeviceId } from '../../lib/platform/syncWireDeviceId.js';

const runtime = vi.hoisted(() => ({ adoption: vi.fn(), notify: vi.fn(), participating: vi.fn(), run: vi.fn() }));
vi.mock('../../lib/core/sync/syncGroupLocalAdoption.js', () => ({ loadSyncGroupLocalAdoption: runtime.adoption }));
vi.mock('../database/betterSqliteDbPort.js', () => ({ createBetterSqliteDbPort: () => ({}) }));
vi.mock('../database/connection.js', () => ({
  openDatabaseConnection: () => ({ sqlite: {} }),
  runWithDatabaseConnectionOwner: async (task: () => unknown) => task()
}));
vi.mock('../database/syncGroupStore.js', () => ({
  loadDesktopSyncGroup: () => ({ group_id: 'group', local_device_identity_key: 'mac' })
}));
vi.mock('./desktopCompanionSyncPreference.js', () => ({ isDesktopCompanionSyncParticipating: runtime.participating }));
vi.mock('./desktopSyncCoordinator.js', () => ({ runDesktopSyncCoordinator: runtime.run }));
vi.mock('./desktopSyncGroupOverviewNotifier.js', () => ({ notifyDesktopSyncGroupOverviewChanged: runtime.notify }));

import { isDesktopReplacingFromPhone, resumeDesktopPhoneAdoption } from './desktopPhoneAdoptionResume.js';

const PHONE = syncWireDeviceId('phone');
const adoption = { groupId: 'group', libraryEpoch: 'adoption-1', endpointUrl: 'http://phone:1',
  providerDeviceId: 'phone', providerDeviceName: 'Phone', providerPlatform: 'ios' };

beforeEach(() => {
  vi.clearAllMocks();
  runtime.adoption.mockResolvedValue(adoption);
  runtime.participating.mockReturnValue(true);
});

it('goes back to the source phone, at the address it last advertised', async () => {
  await resumeDesktopPhoneAdoption(PHONE);
  expect(runtime.run).toHaveBeenLastCalledWith('automatic', expect.objectContaining({
    endpoint_url: 'http://phone:1', local_device_id: 'mac', peer_device_id: 'phone', peer_platform: 'ios'
  }));
  await resumeDesktopPhoneAdoption(PHONE, 'http://phone:2');
  await resumeDesktopPhoneAdoption(PHONE);
  expect(runtime.run).toHaveBeenLastCalledWith('automatic', expect.objectContaining({ endpoint_url: 'http://phone:2' }));
});

it.each([
  ['nothing is being replaced', () => runtime.adoption.mockResolvedValue(null)],
  ['another device is the source', () => runtime.adoption.mockResolvedValue({ ...adoption, providerDeviceId: 'other' })],
  ['the source is a computer', () => runtime.adoption.mockResolvedValue({ ...adoption, providerPlatform: 'darwin' })],
  ['sync is off', () => runtime.participating.mockReturnValue(false)]
])('leaves the phone alone when %s', async (_name, arrange) => {
  arrange();
  await resumeDesktopPhoneAdoption(PHONE);
  expect(runtime.run).not.toHaveBeenCalled();
});

it('reports a replacement only while a phone is its source', async () => {
  expect(await isDesktopReplacingFromPhone('group')).toBe(true);
  runtime.adoption.mockResolvedValue({ ...adoption, providerPlatform: 'darwin' });
  expect(await isDesktopReplacingFromPhone('group')).toBe(false);
  runtime.adoption.mockResolvedValue(null);
  expect(await isDesktopReplacingFromPhone('group')).toBe(false);
});

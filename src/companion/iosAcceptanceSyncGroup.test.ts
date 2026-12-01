import { beforeEach, expect, it, vi } from 'vitest';

import {
  IOS_HOSTED_PROVIDER_DEVICE_ID,
  IOS_HOSTED_SYNC_GROUP_ID
} from '../../lib/platform/iosHostedSyncGroupContract';
import {
  CURRENT_SYNC_PROTOCOL_DESCRIPTOR,
  serializeSyncProtocolTxt
} from '../../lib/platform/syncProtocolContract';
import { syncWireDeviceId } from '../../lib/platform/syncWireDeviceId';

const runtime = vi.hoisted(() => ({ deriveTag: vi.fn(), discover: vi.fn(), group: vi.fn(), key: vi.fn(),
  load: vi.fn(), wait: vi.fn() }));

vi.mock('../../lib/core/sync/workgroupAead', () => ({ deriveWorkgroupTag: runtime.deriveTag }));
vi.mock('../shared/platform/companionWorkspaceRuntimeRepository', () => ({
  FolioleCompanionSync: { loadDiscoveryCandidates: runtime.discover }
}));
vi.mock('../shared/platform/companionWorkspaceDiscovery', () => ({
  loadCompanionDiscoveryCandidates: runtime.load
}));
vi.mock('../shared/platform/companion/companionDesktopDiscoveryWait', () => ({
  waitForCompanionDesktopAdvertisements: runtime.wait
}));
vi.mock('../shared/platform/companion/sync/syncGroupStore', () => ({
  loadCompanionSyncGroup: runtime.group,
  loadCompanionSyncGroupWorkgroupKey: runtime.key
}));

import {
  discoverIosHostedProvider,
  ensureIosAcceptanceSyncGroup
} from './iosAcceptanceSyncGroup';

const endpointUrl = 'http://hosted-provider.local:43123';
const runtimeId = 'runtime-attempt-1';
const groupTag = 'a'.repeat(32);
const discovery = {
  group_id: IOS_HOSTED_SYNC_GROUP_ID,
  group_tag: groupTag,
  protocol: CURRENT_SYNC_PROTOCOL_DESCRIPTOR,
  provider_device_id: syncWireDeviceId(IOS_HOSTED_PROVIDER_DEVICE_ID),
  provider_device_name: 'Acceptance Provider',
  provider_platform: 'macOS',
  runtime_instance_id: runtimeId
};
const protocolTxt = {
  ...serializeSyncProtocolTxt(),
  device_id: syncWireDeviceId(IOS_HOSTED_PROVIDER_DEVICE_ID),
  group_id: IOS_HOSTED_SYNC_GROUP_ID,
  group_tag: groupTag,
  runtime_instance_id: runtimeId
};

beforeEach(() => {
  vi.clearAllMocks();
  runtime.discover.mockResolvedValue({ candidates: [{
    endpoint_url: endpointUrl, protocol_txt: protocolTxt, source: 'nsd'
  }] });
  runtime.load.mockResolvedValue([{ discovery, endpointUrl }]);
  runtime.wait.mockResolvedValue([]);
  runtime.group.mockResolvedValue(null);
  runtime.key.mockResolvedValue(null);
  runtime.deriveTag.mockResolvedValue(groupTag);
});

it('accepts exactly one Network.framework candidate whose TXT and HTTP identity match', async () => {
  await expect(discoverIosHostedProvider()).resolves.toMatchObject({ discovery, endpointUrl });
  expect(runtime.load).toHaveBeenCalledWith([{
    endpointUrl, protocolTxt, source: 'nsd'
  }], expect.any(Function));
});

it('uses the existing discovery session when the initial native snapshot is empty', async () => {
  runtime.discover.mockResolvedValue({ candidates: [] });
  runtime.wait.mockResolvedValue([{ endpoint_url: endpointUrl, protocol_txt: protocolTxt, source: 'nsd' }]);
  await expect(discoverIosHostedProvider()).resolves.toMatchObject({ discovery, endpointUrl });
  expect(runtime.wait).toHaveBeenCalledWith(expect.anything(), undefined, IOS_HOSTED_SYNC_GROUP_ID);
});

it.each([
  ['missing registration', []],
  ['direct endpoint injection', [{ endpoint_url: endpointUrl, protocol_txt: protocolTxt, source: 'direct' }]],
  ['wrong TXT port owner', [{ endpoint_url: endpointUrl, protocol_txt: {
    ...protocolTxt, runtime_instance_id: 'another-runtime'
  }, source: 'nsd' }]],
  ['wrong TXT group', [{ endpoint_url: endpointUrl, protocol_txt: {
    ...protocolTxt, group_id: 'another-group'
  }, source: 'nsd' }]]
])('fails closed for %s', async (_label, candidates) => {
  runtime.discover.mockResolvedValue({ candidates });
  await expect(discoverIosHostedProvider()).rejects.toThrow('ios_hosted_sync_group_discovery_count_0');
});

it('rejects multiple exact hosted providers', async () => {
  const secondEndpoint = 'http://hosted-provider.local:43124';
  runtime.discover.mockResolvedValue({ candidates: [
    { endpoint_url: endpointUrl, protocol_txt: protocolTxt, source: 'nsd' },
    { endpoint_url: secondEndpoint, protocol_txt: protocolTxt, source: 'nsd' }
  ] });
  runtime.load.mockResolvedValue([
    { discovery, endpointUrl }, { discovery, endpointUrl: secondEndpoint }
  ]);
  await expect(discoverIosHostedProvider()).rejects.toThrow('ios_hosted_sync_group_discovery_count_2');
});

it('rejects a restored group whose persisted key does not derive the advertised tag', async () => {
  runtime.group.mockResolvedValue({ group_id: IOS_HOSTED_SYNC_GROUP_ID });
  runtime.key.mockResolvedValue('YQ');
  runtime.deriveTag.mockResolvedValue('b'.repeat(32));
  await expect(ensureIosAcceptanceSyncGroup('/acceptance.db'))
    .rejects.toThrow('sync_group_identity_mismatch');
});

it('returns the sync source from the exact discovered provider identity', async () => {
  runtime.group.mockResolvedValue({ group_id: IOS_HOSTED_SYNC_GROUP_ID,
    devices: [{ device_identity_key: IOS_HOSTED_PROVIDER_DEVICE_ID }] });
  runtime.key.mockResolvedValue('acceptance-workgroup-key');
  await expect(ensureIosAcceptanceSyncGroup('/acceptance.db')).resolves.toMatchObject({
    peer: { sourceHostName: 'Acceptance Provider', sourcePeerId: IOS_HOSTED_PROVIDER_DEVICE_ID }
  });
  expect(runtime.discover).toHaveBeenCalledOnce();
});

it('includes the failed HTTP verification in the existing acceptance error', async () => {
  const failure = { endpointUrl, kind: 'http', status: 503 };
  runtime.load.mockImplementation(async (_candidates, onFailure) => {
    onFailure(failure);
    return [];
  });
  await expect(discoverIosHostedProvider()).rejects.toThrow(`"failures":[${JSON.stringify(failure)}]`);
});

it('verifies the same advertisement again after a timed-out discovery request, like periodic rediscovery', async () => {
  vi.useFakeTimers();
  try {
    const timedOut = { endpointUrl, kind: 'request', message: 'Discovery request timed out.' };
    runtime.load.mockImplementationOnce(async (_candidates, onFailure) => {
      onFailure(timedOut);
      return [];
    });
    const discovered = discoverIosHostedProvider();
    await vi.runAllTimersAsync();
    await expect(discovered).resolves.toMatchObject({ discovery, endpointUrl });
    expect(runtime.load).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it('stops after three timed-out verification passes', async () => {
  vi.useFakeTimers();
  try {
    runtime.load.mockImplementation(async (_candidates, onFailure) => {
      onFailure({ endpointUrl, kind: 'request', message: 'Discovery request timed out.' });
      return [];
    });
    const discovered = expect(discoverIosHostedProvider()).rejects.toThrow('ios_hosted_sync_group_discovery_count_0');
    await vi.runAllTimersAsync();
    await discovered;
    expect(runtime.load).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});

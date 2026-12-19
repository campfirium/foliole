import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { SyncGroupDiscoverySnapshot } from '../../../../lib/platform/syncGroupDiscoveryContract';
import type { CompanionNativeDiscoveryEvent } from '../companionWorkspaceSyncPluginTypes';

import { startCompanionSyncGroupDiscoverySession } from './syncGroupDiscoverySession';

const runtime = vi.hoisted(() => ({ emit: null as null | ((event: unknown) => void), load: vi.fn() }));

vi.mock('../companionWorkspaceRuntimeRepository', () => ({
  FolioleCompanionSync: {
    addListener: async (_name: string, listener: (event: unknown) => void) => {
      runtime.emit = listener;
      return { remove: vi.fn() };
    },
    startDiscoverySession: async () => ({ candidates: [], change: 'started', error_code: null, status: 'searching' }),
    stopDiscoverySession: async () => undefined
  },
  isNativeCompanionNetworkRuntime: () => true
}));
vi.mock('../companionWorkspaceDiscovery', () => ({ loadCompanionDiscoveryCandidates: runtime.load }));

type Candidates = Array<{ endpointUrl: string }>;
const found = (endpointUrl: string) => ({ compatibility: { status: 'compatible' }, endpointUrl, discovery: {
  group_display_name: endpointUrl, group_id: endpointUrl, group_tag: endpointUrl,
  provider_device_id: endpointUrl, provider_device_name: endpointUrl, provider_platform: 'windows' } });
/** Answers each query from the endpoint's own script; an endpoint without one answers at once. */
function answer(script: (endpointUrl: string, attempt: number) => Promise<boolean> | boolean) {
  const attempts = new Map<string, number>();
  runtime.load.mockImplementation(async (candidates: Candidates) => {
    const results = await Promise.all(candidates.map(async ({ endpointUrl }) => {
      const attempt = (attempts.get(endpointUrl) ?? 0) + 1;
      attempts.set(endpointUrl, attempt);
      return await script(endpointUrl, attempt) ? found(endpointUrl) : null;
    }));
    return results.filter(Boolean);
  });
  return attempts;
}
function event(endpoints: string[], extra: Partial<CompanionNativeDiscoveryEvent> = {}): CompanionNativeDiscoveryEvent {
  return { candidates: endpoints.map((endpoint_url) => ({ endpoint_url, protocol_txt: {}, source: 'nsd' as const })),
    change: 'found', error_code: null, status: 'results', ...extra };
}
const running: Array<() => Promise<void>> = [];
async function start() {
  const snapshots: SyncGroupDiscoverySnapshot[] = [];
  const stop = await startCompanionSyncGroupDiscoverySession((snapshot) => snapshots.push(snapshot));
  running.push(stop);
  const listed = () => snapshots.at(-1)?.candidates.map((candidate) => candidate.group_id);
  const emit = async (next: CompanionNativeDiscoveryEvent) => {
    runtime.emit?.(next);
    await vi.advanceTimersByTimeAsync(0);
  };
  return { emit, listed, snapshots, stop };
}

beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); });
afterEach(async () => {
  await Promise.all(running.splice(0).map((stop) => stop()));
  vi.useRealTimers();
});

it('does not let a slow earlier query overwrite the newer list', async () => {
  let failFirst = () => {};
  answer((endpoint, attempt) => endpoint === 'http://a' && attempt === 1
    ? new Promise<boolean>((resolve) => { failFirst = () => resolve(false); }) : true);
  const session = await start();
  await session.emit(event(['http://a']));
  await session.emit(event(['http://a', 'http://b']));
  failFirst();
  await vi.advanceTimersByTimeAsync(30_000);

  expect(session.listed()).toEqual(['http://a', 'http://b']);
});

it('adds a group whose first query failed without another native event', async () => {
  answer((endpoint, attempt) => endpoint === 'http://a' || attempt > 1);
  const session = await start();
  await session.emit(event(['http://a', 'http://b']));
  expect(session.listed()).toEqual(['http://a']);
  await vi.advanceTimersByTimeAsync(30_000);

  expect(session.listed()).toEqual(['http://a', 'http://b']);
});

it('stops retrying an unreachable endpoint and retries nothing after cleanup', async () => {
  const attempts = answer(() => false);
  const session = await start();
  await session.emit(event(['http://a']));
  await vi.advanceTimersByTimeAsync(120_000);
  expect(attempts.get('http://a')).toBe(4);
  expect(session.snapshots.at(-1)?.status).toBe('connection_failed');

  await session.emit(event(['http://a']));
  await session.stop();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(attempts.get('http://a')).toBe(5);
});

it('keeps the listed groups when Android fails to resolve one more service', async () => {
  answer(() => true);
  const session = await start();
  await session.emit(event(['http://a']));
  await session.emit(event(['http://a'], { change: 'failed', error_code: 'nsd_resolve_3', status: 'unavailable' }));

  expect(session.listed()).toEqual(['http://a']);
  expect(session.snapshots.at(-1)?.status).toBe('results');
});

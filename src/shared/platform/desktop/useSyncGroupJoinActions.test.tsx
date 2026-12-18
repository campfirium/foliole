import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';


vi.mock('../../localization/LocalizationProvider', () => ({ useTranslation: () => (key: string) => key }));
const choice = vi.hoisted(() => ({ select: vi.fn(async () => 'use-group' as string | null) }));
vi.mock('../../ui/chooseSyncGroupJoinMode', () => ({ chooseSyncGroupJoinMode: choice.select }));

const runtime = vi.hoisted(() => ({
  events: [] as string[],
  complete: vi.fn(),
  overview: vi.fn(async () => ({ replacing_from_phone: true })),
  request: vi.fn(async () => {
    runtime.events.push('request');
    return {
      current_device: null,
      join_request: { expires_at: new Date(Date.now() + 60_000).toISOString() }
    };
  }),
  stop: vi.fn(async () => {
    runtime.events.push('stop');
  })
}));

vi.mock('../desktopSyncGroupRuntimeRepository', () => ({
  completeDesktopSyncGroupJoin: runtime.complete,
  discoverDesktopSyncGroups: vi.fn(),
  loadDesktopSyncGroupOverview: runtime.overview,
  onDesktopSyncGroupDiscoveryChanged: vi.fn(),
  requestDesktopSyncGroupJoin: runtime.request,
  stopDiscoveringDesktopSyncGroups: runtime.stop
}));

import { useDesktopSyncGroupJoinActions } from './useSyncGroupJoinActions';

beforeEach(() => {
  vi.clearAllMocks();
  runtime.events.length = 0;
  // clearAllMocks keeps implementations, so a case that never completes would leak into the next ones.
  runtime.complete.mockReset().mockImplementation(async () => {
    runtime.events.push('complete');
    return { current_device: { device_name: 'V', platform: 'win32' } };
  });
  choice.select.mockResolvedValue('use-group');
});

afterEach(() => vi.useRealTimers());

function renderActions(setOverview = vi.fn(), providerPlatform = 'darwin') {
  const hook = renderHook(() => useDesktopSyncGroupJoinActions({
    overview: { join_candidates: [{ endpoint_url: 'http://maci.local:38641', group_display_name: 'Home Library',
      provider_platform: providerPlatform }] } as never,
    setError: vi.fn(), setIsLoading: vi.fn(), setOverview, setPendingActionId: vi.fn()
  }));
  return { ...hook, setOverview };
}

it('requests admission before stopping discovery, then completes after approval', async () => {
  const { result, setOverview } = renderActions();

  await act(() => result.current.requestJoin('http://maci.local:38641'));

  expect(choice.select).toHaveBeenCalledWith(expect.any(Function), 'Home Library', { allowGroupOverwrite: true });
  expect(runtime.events).toEqual(['request', 'stop', 'complete']);
  expect(setOverview).toHaveBeenLastCalledWith({
    current_device: { device_name: 'V', platform: 'win32' }
  });
});

it.each(['sync_group_join_not_accepted', 'sync_group_sync_incomplete'])(
  'retries completion while %s remains pending', async errorCode => {
  vi.useFakeTimers();
  runtime.complete.mockImplementationOnce(async () => {
    runtime.events.push('complete-pending');
    throw new Error(errorCode);
  });
  const { result } = renderActions();

  const completion = result.current.requestJoin('http://maci.local:38641');
  await vi.waitFor(() => expect(runtime.complete).toHaveBeenCalledTimes(1));
  await vi.advanceTimersByTimeAsync(1_000);
  await act(() => completion);

  expect(runtime.events).toEqual(['request', 'stop', 'complete-pending', 'complete']);
});


it('leaves a replacement from a phone to the settings notice when the join window closes', async () => {
  vi.useFakeTimers();
  runtime.complete.mockImplementation(async () => { throw new Error('sync_group_sync_incomplete'); });
  const { result, setOverview } = renderActions(vi.fn(), 'ios');

  const completion = result.current.requestJoin('http://maci.local:38641');
  await vi.advanceTimersByTimeAsync(61_000);
  await act(() => completion);

  expect(setOverview).toHaveBeenLastCalledWith({ replacing_from_phone: true });
});

it('does not request or start sync when the data choice is cancelled', async () => {
  choice.select.mockResolvedValue(null);
  const { result } = renderActions();
  await act(() => result.current.requestJoin('http://maci.local:38641'));
  expect(runtime.events).toEqual([]);
});

it.each(['use-group', 'overwrite'])('passes the explicit %s direction before requesting approval', async (mode) => {
  choice.select.mockResolvedValue(mode);
  const { result } = renderActions();
  await act(() => result.current.requestJoin('http://maci.local:38641'));
  expect(runtime.request).toHaveBeenCalledWith('http://maci.local:38641', mode);
});

it('does not offer replacing the whole group when joining through a phone', async () => {
  choice.select.mockResolvedValue(null);
  const { result } = renderActions(vi.fn(), 'android-capacitor');

  await act(() => result.current.requestJoin('http://maci.local:38641'));

  expect(choice.select).toHaveBeenCalledWith(expect.any(Function), 'Home Library', { allowGroupOverwrite: false });
  expect(runtime.request).not.toHaveBeenCalled();
});

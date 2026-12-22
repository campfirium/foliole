import { beforeEach, describe, expect, it, vi } from 'vitest';

const loadBootstrap = vi.fn();
const initializeIosCompanionDatabase = vi.fn();
const resumeReset = vi.hoisted(() => vi.fn(async () => {}));
const capacitorState = vi.hoisted(() => ({
  isPluginAvailable: vi.fn(() => true),
  getPlatform: vi.fn(() => 'ios'),
  isNativePlatform: vi.fn(() => true)
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: capacitorState,
  registerPlugin: () => ({ loadBootstrap })
}));

vi.mock('./companion/runtime/iosCompanionDatabaseBootstrap', () => ({ initializeIosCompanionDatabase }));
vi.mock('./companion/runtime/iosCompanionAppDataReset', () => ({ resumeIosCompanionAppDataReset: resumeReset }));

beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    window.localStorage.clear();
    resumeReset.mockResolvedValue(undefined);
    initializeIosCompanionDatabase.mockImplementation(async (state) => ({
      ...state,
      database_path: '/Library/CapacitorDatabase/foliole-companionSQLite.db',
      database_ready: true,
      device_id: 'ios-frozen-execution-id',
      device_name: state.host_name
    }));
});

describe('companionBootstrap ios boundary', () => {
  it('does not open the library when an interrupted clear cannot finish', async () => {
    resumeReset.mockRejectedValue(new Error('Files unavailable'));
    const { loadCompanionBootstrapState } = await import('./companionBootstrap');
    await expect(loadCompanionBootstrapState()).rejects.toThrow('Files unavailable');
    expect(loadBootstrap).not.toHaveBeenCalled();
    expect(initializeIosCompanionDatabase).not.toHaveBeenCalled();
  });

  it('loads ios bootstrap through the native plugin without creating a web identity', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    loadBootstrap.mockResolvedValue({
      booted_at: '2026-07-19T08:00:00Z',
      database_path: null,
      database_ready: false,
      host_name: 'iPhone',
      runtime_kind: 'ios-capacitor'
    });
    const { loadCompanionBootstrapState } = await import('./companionBootstrap');

    await expect(loadCompanionBootstrapState()).resolves.toEqual({
      booted_at: '2026-07-19T08:00:00Z',
      database_path: '/Library/CapacitorDatabase/foliole-companionSQLite.db',
      database_ready: true,
      device_id: 'ios-frozen-execution-id',
      device_name: 'iPhone',
      host_name: 'iPhone',
      runtime_kind: 'ios-capacitor'
    });
    expect(loadBootstrap).toHaveBeenCalledTimes(1);
    expect(initializeIosCompanionDatabase).toHaveBeenCalledWith(expect.objectContaining({
      database_ready: false,
      runtime_kind: 'ios-capacitor'
    }));
    expect(setItem).not.toHaveBeenCalled();
  });

  it('keeps the same ios bootstrap identity for later sync consumers', async () => {
    loadBootstrap.mockResolvedValue({
      booted_at: '2026-07-19T08:00:00Z',
      database_path: null,
      database_ready: false,
      host_name: 'iPhone',
      runtime_kind: 'ios-capacitor'
    });
    const { loadCompanionBootstrapState } = await import('./companionBootstrap');

    const startup = await loadCompanionBootstrapState();
    const structureSync = await loadCompanionBootstrapState();
    const foregroundSync = await loadCompanionBootstrapState();

    expect(structureSync).toBe(startup);
    expect(foregroundSync).toBe(startup);
    expect(loadBootstrap).toHaveBeenCalledTimes(1);
    expect(initializeIosCompanionDatabase).toHaveBeenCalledTimes(1);
  });
});

describe('companionBootstrap ios failure', () => {
  it('names the phone and the reason when the library cannot be opened', async () => {
    loadBootstrap.mockResolvedValue({
      booted_at: '2026-07-19T08:00:00Z', database_path: null, database_ready: false,
      host_name: 'iPhone', runtime_kind: 'ios-capacitor'
    });
    initializeIosCompanionDatabase.mockRejectedValue(
      Object.assign(new Error('Companion database blocked: newer-version'), { reason: 'newer-version' }));
    const { loadCompanionBootstrapState } = await import('./companionBootstrap');
    await expect(loadCompanionBootstrapState()).rejects.toMatchObject({
      hostName: 'iPhone', message: 'Companion database blocked: newer-version', newerVersion: true
    });
    initializeIosCompanionDatabase.mockResolvedValue(undefined);
  });
});

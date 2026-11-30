import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import {
  createSyncGroupDeviceIdentity,
  canonicalizeLibraryPath,
  parseDeviceAnchor
} from '../lib/platform/syncGroupUnifiedContract.js';

import { AGENT_CONTROL_APP_GROUP } from './agentControl/agentControlSessionPath.js';
import {
  loadMacosSecurityScopedBookmarkAdapter,
  type MacosSecurityScopedBookmarkAdapter
} from './macosSecurityScopedBookmarksNative.js';

const ANCHOR_FILE = 'anchor-v1';

type AppGroupAdapterLoadResult =
  | { adapter: Pick<MacosSecurityScopedBookmarkAdapter, 'appGroupContainerPath'>; status: 'ready' }
  | { message: string; status: 'module_unavailable' | 'platform_not_supported' };

export interface DesktopDeviceAnchorOptions {
  env?: NodeJS.ProcessEnv;
  loadAdapter?: (platform: NodeJS.Platform) => AppGroupAdapterLoadResult;
  platform?: NodeJS.Platform;
}

export function resolveDesktopDeviceAnchorFilePath(options: DesktopDeviceAnchorOptions = {}) {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const testStateRoot = env.FOLIOLE_ELECTRON_TEST_STATE_ROOT?.trim();
  // Daily macOS DEV keeps its own library, so its anchor stays in its own runtime state;
  // only installed channels read the App Group, whose consent prompt blocks startup.
  if (testStateRoot) {
    const pathApi = platform === 'win32' ? path.win32 : path.posix;
    if (!pathApi.isAbsolute(testStateRoot)) throw new Error('device_anchor_test_state_root_invalid');
    return pathApi.join(testStateRoot, 'device-identity', ANCHOR_FILE);
  }
  if (platform === 'darwin') {
    if (env.FOLIOLE_BUILD_CHANNEL === 'source') {
      const userData = env.FOLIOLE_USER_DATA_PATH?.trim();
      if (!userData || !path.posix.isAbsolute(userData)) throw new Error('device_anchor_source_path_unavailable');
      return path.posix.join(userData, 'device-identity', ANCHOR_FILE);
    }
    // Unsigned automated processes must not open the installed app's group container:
    // macOS asks the user for consent there and blocks the synchronous read until answered.
    if (env.VITEST || env.FOLIOLE_ELECTRON_NATIVE_HIDDEN === '1' || env.FOLIOLE_MACOS_DAILY_DEBUG === '1') {
      throw new Error('device_anchor_test_state_root_required');
    }
    const loaded = (options.loadAdapter ?? loadMacosSecurityScopedBookmarkAdapter)(platform);
    if (loaded.status !== 'ready') throw new Error(`device_anchor_store_unavailable:${loaded.status}`);
    const container = loaded.adapter.appGroupContainerPath(AGENT_CONTROL_APP_GROUP);
    if (!container.ok) throw new Error(`device_anchor_store_unavailable:${container.errorCode}`);
    return path.posix.join(container.path, 'device-identity', ANCHOR_FILE);
  }
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA?.trim();
    if (!localAppData || !path.win32.isAbsolute(localAppData)) {
      throw new Error('device_anchor_local_app_data_unavailable');
    }
    return path.win32.join(localAppData, 'Foliole', 'device-identity', ANCHOR_FILE);
  }
  if (platform === 'linux') return resolveLinuxAnchorFilePath(env);
  throw new Error(`device_anchor_platform_unsupported:${platform}`);
}

/** XDG data home, outside userData and the library; the spec ignores relative overrides. */
function resolveLinuxAnchorFilePath(env: NodeJS.ProcessEnv) {
  const configured = env.XDG_DATA_HOME?.trim();
  let dataHome = configured && path.posix.isAbsolute(configured) ? configured : null;
  if (!dataHome) {
    const home = env.HOME?.trim();
    if (!home || !path.posix.isAbsolute(home)) throw new Error('device_anchor_home_unavailable');
    dataHome = path.posix.join(home, '.local', 'share');
  }
  return path.posix.join(dataHome, 'Foliole', 'device-identity', ANCHOR_FILE);
}

export async function loadOrCreateDesktopDeviceAnchor(
  filePath: string,
  createAnchor: () => string = randomUUID
) {
  try {
    return await readAnchor(filePath);
  } catch (error) {
    if (!hasCode(error, 'ENOENT')) throw error;
  }
  const anchor = parseDeviceAnchor(createAnchor().toLowerCase());
  await fs.mkdir(path.dirname(filePath), { mode: 0o700, recursive: true });
  try {
    await fs.writeFile(filePath, `${anchor}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    return anchor;
  } catch (error) {
    if (!hasCode(error, 'EEXIST')) throw error;
    return readAnchor(filePath);
  }
}

export async function loadDesktopDeviceIdentity(args: {
  anchorOptions?: DesktopDeviceAnchorOptions;
  groupId: string;
  libraryPath: string;
  realpath?: (value: string) => Promise<string>;
}) {
  const platform = args.anchorOptions?.platform ?? process.platform;
  const anchorFile = resolveDesktopDeviceAnchorFilePath(args.anchorOptions);
  const deviceAnchor = await loadOrCreateDesktopDeviceAnchor(anchorFile);
  const canonicalPath = await (args.realpath ?? fs.realpath)(args.libraryPath);
  return {
    anchor_file: anchorFile,
    identity: createSyncGroupDeviceIdentity({
      device_anchor: deviceAnchor,
      group_id: args.groupId,
      library_path: canonicalPath,
      path_flavor: platform === 'win32' ? 'windows' : 'posix'
    })
  };
}

async function readAnchor(filePath: string) {
  const value = await fs.readFile(filePath, 'utf8');
  return parseAnchorFile(value);
}

function parseAnchorFile(value: string) {
  if (!value.endsWith('\n') || value.indexOf('\n') !== value.length - 1) {
    throw new Error('device_anchor_file_invalid');
  }
  return parseDeviceAnchor(value.slice(0, -1));
}

/** Startup binds permanent writers before synchronous workspace initialization can edit lists. */
export function loadDesktopLibraryWriterBinding(libraryPath: string, options: DesktopDeviceAnchorOptions = {}) {
  const filePath = resolveDesktopDeviceAnchorFilePath(options);
  let deviceAnchor: string;
  try {
    deviceAnchor = parseAnchorFile(readFileSync(filePath, 'utf8'));
  } catch (error) {
    if (!hasCode(error, 'ENOENT')) throw error;
    mkdirSync(path.dirname(filePath), { mode: 0o700, recursive: true });
    try {
      writeFileSync(filePath, `${randomUUID()}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    } catch (writeError) {
      if (!hasCode(writeError, 'EEXIST')) throw writeError;
    }
    deviceAnchor = parseAnchorFile(readFileSync(filePath, 'utf8'));
  }
  const platform = options.platform ?? process.platform;
  return { deviceAnchor, libraryPath: canonicalizeLibraryPath(realpathSync(libraryPath),
    platform === 'win32' ? 'windows' : 'posix') };
}

function hasCode(error: unknown, code: string) {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === code);
}

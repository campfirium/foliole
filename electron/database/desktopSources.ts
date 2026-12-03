import fs from 'node:fs';
import path from 'node:path';

import type { DatabaseRow } from '../../lib/core/database/driver.js';
import { recordImportSourceSync } from '../../lib/core/database/importPipelineRecords.js';
import { loadOrCreateDatabaseHostName } from '../../lib/core/database/syncHostIdentity.js';
import type { ImportManagerSourceDraft } from '../../lib/core/import/importManagerSettings.js';

import { openDatabaseConnection } from './connection.js';
import { loadDesktopDeviceId } from './deviceIdentity.js';
import { isLocalExternalFolder } from './externalSearchFolderIdentity.js';
import { readwiseSourceOwner } from './readwiseSourceIdentity.js';
import { resolveWatchedHistoricalSourceRef } from './watchedHistoricalSourceMapping.js';
import { loadLocalWatchedSourceByRuleId } from './watchedLocalSource.js';

export type DesktopSourceType = 'external' | 'readwise' | 'watched';

export interface DesktopSourceRecord extends DatabaseRow {
  config_ref: string;
  host_name: string;
  host_platform: string;
  path_flavor: 'posix' | 'windows';
  root_path: string;
  source_ref: string;
  source_type: DesktopSourceType;
  type_settings_json: string;
  updated_at: string;
}

export function loadCurrentDesktopHost() {
  const driver = openDatabaseConnection().driver;
  const hostName = loadOrCreateDatabaseHostName(driver, new Date().toISOString());
  const member = driver.queryOne<{ host_name: string; host_platform: string }>(
    `SELECT d.device_name AS host_name, d.platform AS host_platform FROM sync_group_local_state l
     JOIN sync_group_devices d ON d.group_id = l.group_id AND d.device_identity_key = l.local_device_identity_key
     WHERE l.singleton_id = 1 AND l.state = 'active' AND d.state = 'active' LIMIT 1`
  );
  return { name: member?.host_name ?? hostName, platform: member?.host_platform ?? process.platform };
}

function pathFlavor(rootPath: string): DesktopSourceRecord['path_flavor'] {
  return /^[A-Za-z]:[\\/]/u.test(rootPath) || rootPath.includes('\\') ? 'windows' : 'posix';
}

export function loadDesktopSource(sourceRef: string) {
  return openDatabaseConnection().driver.queryOne<DesktopSourceRecord>(
    `SELECT source_ref, source_type, config_ref, host_name, host_platform, root_path,
       path_flavor, type_settings_json, updated_at FROM desktop_sources WHERE source_ref = ?`,
    [sourceRef]
  ) ?? null;
}

export function loadDesktopSourceByConfig(sourceType: DesktopSourceType, configRef: string) {
  return openDatabaseConnection().driver.queryOne<DesktopSourceRecord>(
    `SELECT source_ref, source_type, config_ref, host_name, host_platform, root_path,
       path_flavor, type_settings_json, updated_at FROM desktop_sources
     WHERE source_type = ? AND config_ref = ?`, [sourceType, configRef]
  ) ?? null;
}

export function loadDesktopSourcesByType(sourceType: DesktopSourceType) {
  return openDatabaseConnection().driver.queryAll<DesktopSourceRecord>(
    `SELECT source_ref, source_type, config_ref, host_name, host_platform, root_path,
       path_flavor, type_settings_json, updated_at FROM desktop_sources WHERE source_type = ?`,
    [sourceType]
  );
}

export function upsertDesktopSource(input: {
  configRef: string; hostName?: string; hostPlatform?: string; rootPath: string;
  sourceRef?: string; sourceType: DesktopSourceType; typeSettings?: unknown; updatedAt: string;
  ownerDeviceIdentityKey?: string | null;
}) {
  const host = loadCurrentDesktopHost();
  const sourceRef = input.sourceRef ?? `${input.sourceType}:${input.configRef}`;
  const settings = (input.sourceType === 'readwise' || input.sourceType === 'external') ? {
    ...(input.typeSettings && typeof input.typeSettings === 'object' ? input.typeSettings : {}),
    ownerDeviceIdentityKey: input.ownerDeviceIdentityKey === undefined
      ? (input.sourceType === 'external' && input.typeSettings && typeof input.typeSettings === 'object' &&
        'ownerDeviceIdentityKey' in input.typeSettings ? input.typeSettings.ownerDeviceIdentityKey : loadDesktopDeviceId())
      : input.ownerDeviceIdentityKey
  } : input.typeSettings ?? {};
  openDatabaseConnection().driver.execute(
    `INSERT INTO desktop_sources (source_ref, source_type, config_ref, host_name, host_platform,
       root_path, path_flavor, type_settings_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(source_type, config_ref) DO UPDATE SET host_name = excluded.host_name,
       host_platform = excluded.host_platform, root_path = excluded.root_path,
       path_flavor = excluded.path_flavor, type_settings_json = excluded.type_settings_json,
       updated_at = excluded.updated_at`,
    [sourceRef, input.sourceType, input.configRef, input.hostName ?? host.name,
      input.hostPlatform ?? host.platform, input.rootPath.trim(), pathFlavor(input.rootPath),
      JSON.stringify(settings), input.updatedAt, input.updatedAt]
  );
  return loadDesktopSourceByConfig(input.sourceType, input.configRef)!;
}

function hydrateSource(sourceType: 'readwise' | 'watched', source: ImportManagerSourceDraft) {
  const persisted = sourceType === 'watched'
    ? loadLocalWatchedSourceByRuleId(source.id)
    : loadDesktopSourceByConfig(sourceType, source.id);
  if (sourceType === 'watched') {
    if (!persisted) {
      return { ...source, archivePath: '', highlightPath: '', primaryPath: '' };
    }
  }
  if (!persisted) return source;
  let settings: Record<string, unknown> = {};
  try { settings = JSON.parse(persisted.type_settings_json) as Record<string, unknown>; } catch { /* history only */ }
  return {
    ...source,
    archivePath: typeof settings.archivePath === 'string' ? settings.archivePath : source.archivePath,
    highlightPath: typeof settings.highlightPath === 'string' ? settings.highlightPath : source.highlightPath,
    primaryPath: persisted.root_path
  };
}

export function hydrateWatchedImportManagerSources<T extends { sources: ImportManagerSourceDraft[] }>(settings: T): T {
  return {
    ...settings,
    sources: settings.sources.map((source) => hydrateSource('watched', source))
  };
}

export function loadCurrentHostDesktopSources(sourceType: DesktopSourceType) {
  const host = loadCurrentDesktopHost();
  return openDatabaseConnection().driver.queryAll<DesktopSourceRecord>(
    `SELECT source_ref, source_type, config_ref, host_name, host_platform, root_path,
       path_flavor, type_settings_json, updated_at FROM desktop_sources
     WHERE source_type = ? AND CASE WHEN source_type IN ('readwise', 'external')
       THEN CASE WHEN json_valid(type_settings_json) THEN json_extract(type_settings_json, '$.ownerDeviceIdentityKey') = ? ELSE 0 END
       ELSE host_name = ? END ORDER BY updated_at, source_ref`,
    [sourceType, loadDesktopDeviceId(), host.name]
  );
}

export function resolveDesktopSourceAddress(
  sourceRef: string,
  location: string,
  options: { requireAvailableRoot?: boolean } = {}
) {
  return createDesktopSourceAddressResolver(sourceRef, options)(location);
}

/** Reads the source once, for callers resolving many locations of the same source. */
export function createDesktopSourceAddressResolver(
  sourceRef: string,
  options: { requireAvailableRoot?: boolean } = {}
) {
  const source = loadDesktopSource(resolveWatchedHistoricalSourceRef(sourceRef));
  const usable = source && (options.requireAvailableRoot === false
    ? isDesktopSourceConnected(source)
    : isDesktopSourceExecutable(source));
  return (location: string) => usable ? resolveLocationInSource(source, location) : null;
}

function resolveLocationInSource(source: DesktopSourceRecord, location: string) {
  const pathApi = source.path_flavor === 'windows' ? path.win32 : path.posix;
  const normalized = location.replaceAll('\\', '/').replace(/^\.\//u, '');
  if (!normalized || normalized === '..' || normalized.startsWith('../') || pathApi.isAbsolute(normalized)) return null;
  const resolved = pathApi.resolve(source.root_path, normalized);
  const relative = pathApi.relative(pathApi.resolve(source.root_path), resolved);
  return relative === '..' || relative.startsWith(`..${pathApi.sep}`) || pathApi.isAbsolute(relative) ? null : resolved;
}

export function isDesktopSourceExecutable(source: DesktopSourceRecord) {
  return isDesktopSourceConnected(source) && fs.existsSync(source.root_path);
}

export function isDesktopSourceConnected(source: DesktopSourceRecord) {
  if (!source.root_path.trim()) return false;
  if (source.source_type === 'watched') {
    const binding = openDatabaseConnection().driver.queryOne<{
      connection_status: string; owner_device_identity_key: string | null
    }>(`SELECT connection_status, owner_device_identity_key FROM watched_folder_bindings
      WHERE source_ref = ? AND deleted_at IS NULL`, [source.source_ref]);
    const localId = loadDesktopDeviceId();
    return Boolean(localId) && binding?.owner_device_identity_key === localId &&
      binding?.connection_status === 'connected';
  }
  try {
    if (source.source_type === 'external' && !isLocalExternalFolder(source)) return false;
    if (source.source_type === 'readwise') {
      const owner = readwiseSourceOwner(source.type_settings_json);
      if (!owner || owner !== loadDesktopDeviceId()) return false;
    }
    const settings = JSON.parse(source.type_settings_json) as Record<string, unknown>;
    return settings.connectionStatus !== 'needs-folder';
  } catch {
    return false;
  }
}

export function recordDesktopImportLocation(input: {
  configRef: string; location: string; sourceFingerprint: string;
  sourceType: DesktopSourceType; updatedAt: string;
}) {
  const source = loadDesktopSourceByConfig(input.sourceType, input.configRef);
  if (!source) return;
  const location = input.location.replaceAll('\\', '/').replace(/^\.\//u, '');
  if (!location || location === '..' || location.startsWith('../')) return;
  const driver = openDatabaseConnection().driver;
  driver.execute(
    'UPDATE import_sources SET source_ref = ?, source_location = ? WHERE source_fingerprint = ?',
    [source.source_ref, location, input.sourceFingerprint]
  );
  recordImportSourceSync(driver, input.sourceFingerprint, input.updatedAt);
}

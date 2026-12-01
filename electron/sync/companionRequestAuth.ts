import type http from 'node:http';

import { resolveSyncDeviceAlias } from '../../lib/platform/syncDeviceAlias.js';
import { syncWireDeviceId } from '../../lib/platform/syncWireDeviceId.js';
import { loadBackupRestorePendingSync } from '../database/backupRestorePendingSync.js';
import { isDesktopSyncGroupDeviceBlocked } from '../database/syncGroupMemberStateStore.js';
import { loadDesktopSyncGroup } from '../database/syncGroupStore.js';

import { verifyCompanionRequestSignature } from './companionRequestSignature.js';
import {
  isDesktopSyncGroupMemberStateReady
} from './desktopSyncGroupMemberStateReadiness.js';
import { consumeDesktopWorkgroupNonce, loadDesktopWorkgroupKey } from './workgroupKeyStore.js';

const AUTH_WINDOW_MS = 60 * 1000;
const NONCE_TTL_MS = 2 * 60 * 1000;
const NONCE_CACHE_LIMIT_PER_DEVICE = 2_048;
const usedNonceExpiryByDevice = new Map<string, Map<string, number>>();

interface CompanionRequestAuthSuccess {
  device_id: string;
  device_name: string;
  ok: true;
  /** No device row of the group matches the wire ID; `device_id` is then the wire ID itself. */
  unresolved: boolean;
  wire_device_id: string;
}

interface CompanionRequestAuthFailure {
  error: 'expired_timestamp' | 'invalid_signature' | 'missing_headers' |
    'replayed_nonce' | 'sync_group_device_not_active' | 'sync_group_member_state_required' |
    'sync_group_workgroup_key_missing' | 'backup_restore_sync_confirmation_required' |
    'sync_device_alias_ambiguous';
  ok: false;
  status_code: 401 | 409;
}

export type CompanionRequestAuthResult = CompanionRequestAuthFailure | CompanionRequestAuthSuccess;

export interface CompanionRequestAuthContext {
  allowUnknownDevice: boolean;
  auth: CompanionRequestAuthSuccess;
  groupId: string;
  requireMemberState: boolean;
  workgroup: NonNullable<ReturnType<typeof loadDesktopWorkgroupKey>>;
}

export function clearCompanionRequestNonceCache() {
  usedNonceExpiryByDevice.clear();
}

export function authenticateCompanionRequest(args: {
  allowUnknownDevice?: boolean;
  bodySha256?: string;
  bodyText?: string;
  nowMs?: number;
  requireMemberState?: boolean;
  request: http.IncomingMessage;
}): CompanionRequestAuthResult {
  const result = authenticateCompanionRequestContext(args);
  return 'auth' in result ? result.auth : result;
}

export function authenticateCompanionRequestContext(args: {
  allowUnknownDevice?: boolean;
  bodySha256?: string;
  bodyText?: string;
  nowMs?: number;
  requireMemberState?: boolean;
  request: http.IncomingMessage;
}): CompanionRequestAuthFailure | CompanionRequestAuthContext {
  if (loadBackupRestorePendingSync()) return failure('backup_restore_sync_confirmation_required', 409);
  const headers = readAuthenticationHeaders(args.request);
  if (!headers.deviceId || !headers.groupId || !headers.nonce || !headers.signature || !headers.timestamp) {
    return failure('missing_headers', 401);
  }
  const workgroupKey = loadDesktopWorkgroupKey(headers.groupId);
  if (!workgroupKey) return failure('sync_group_workgroup_key_missing', 401);
  const nowMs = args.nowMs ?? Date.now();
  if (!isFreshTimestamp(headers.timestamp, nowMs)) return failure('expired_timestamp', 401);
  const valid = verifyCompanionRequestSignature({
    ...(args.bodySha256 === undefined ? {} : { bodySha256: args.bodySha256 }),
    ...(args.bodyText === undefined ? {} : { bodyText: args.bodyText }),
    method: args.request.method ?? 'GET', nonce: headers.nonce,
    pathWithQuery: pathWithQuery(args.request), secret: workgroupKey.group_key,
    signature: headers.signature, timestamp: headers.timestamp
  });
  if (!valid) return failure('invalid_signature', 401);
  if (!consumeNonce(headers.deviceId, headers.nonce, nowMs)
      || !consumeDesktopWorkgroupNonce(headers.groupId, `${headers.timestamp}:${headers.nonce}`,
        Date.parse(headers.timestamp), nowMs)) {
    return failure('replayed_nonce', 409);
  }
  const resolved = resolveDeviceId(headers.groupId, headers.deviceId);
  if (resolved === 'ambiguous') return failure('sync_device_alias_ambiguous', 401);
  const deviceId = resolved ?? headers.deviceId;
  const device = resolved ? validateActiveDevice(headers.groupId, resolved) : null;
  if (!device && !args.allowUnknownDevice) return failure('sync_group_device_not_active', 401);
  if (device && args.requireMemberState && !isDesktopSyncGroupMemberStateReady(deviceId)) {
    return failure('sync_group_member_state_required', 409);
  }
  return {
    allowUnknownDevice: Boolean(args.allowUnknownDevice),
    auth: { device_id: deviceId, device_name: device?.device_name ?? deviceId, ok: true,
      unresolved: !resolved, wire_device_id: headers.deviceId },
    groupId: headers.groupId,
    requireMemberState: Boolean(args.requireMemberState),
    workgroup: workgroupKey
  };
}

export function revalidateCompanionRequestAuthorization(
  context: CompanionRequestAuthContext
): CompanionRequestAuthFailure | CompanionRequestAuthSuccess {
  if (loadBackupRestorePendingSync()) return failure('backup_restore_sync_confirmation_required', 409);
  const currentKey = loadDesktopWorkgroupKey(context.groupId);
  if (!currentKey || currentKey.group_key !== context.workgroup.group_key) {
    return failure('sync_group_workgroup_key_missing', 401);
  }
  const device = validateActiveDevice(context.groupId, context.auth.device_id);
  if (!device && !context.allowUnknownDevice) return failure('sync_group_device_not_active', 401);
  if (device && context.requireMemberState && !isDesktopSyncGroupMemberStateReady(context.auth.device_id)) {
    return failure('sync_group_member_state_required', 409);
  }
  return { ...context.auth, device_name: device?.device_name ?? context.auth.device_id };
}

/** Scans every device row, whatever its state, so a left device is still named and then rejected. */
function resolveDeviceId(groupId: string, wireDeviceId: string) {
  const group = loadDesktopSyncGroup();
  if (group?.group_id !== groupId) return null;
  try {
    return resolveSyncDeviceAlias(group.devices, wireDeviceId, syncWireDeviceId)?.device_identity_key ?? null;
  } catch {
    return 'ambiguous' as const;
  }
}

/**
 * Names the sender of a member state. A device the group has no row for is accepted only
 * when the identity in the body produces the wire ID that signed the request.
 */
export function companionMemberStateSender(auth: CompanionRequestAuthSuccess, bodyText: string) {
  if (!auth.unresolved) return auth.device_id;
  const sender = (JSON.parse(bodyText) as { sender_device_identity_key?: unknown }).sender_device_identity_key;
  if (typeof sender !== 'string' || !sender || syncWireDeviceId(sender) !== auth.wire_device_id) {
    throw new Error('sync_group_member_state_identity_mismatch');
  }
  return sender;
}

function validateActiveDevice(groupId: string, deviceId: string) {
  const group = loadDesktopSyncGroup();
  if (isDesktopSyncGroupDeviceBlocked(groupId, deviceId)) return null;
  return group?.group_id === groupId
    ? group.devices.find((device) => device.device_identity_key === deviceId && device.state === 'active') ?? null
    : null;
}

function readAuthenticationHeaders(request: http.IncomingMessage) {
  return {
    deviceId: readHeader(request.headers, 'x-device-id'),
    groupId: readHeader(request.headers, 'x-sync-group-id'),
    nonce: readHeader(request.headers, 'x-nonce'),
    signature: readHeader(request.headers, 'x-signature'),
    timestamp: readHeader(request.headers, 'x-timestamp')
  };
}

function consumeNonce(deviceId: string, nonce: string, nowMs: number) {
  const cache = usedNonceExpiryByDevice.get(deviceId) ?? new Map<string, number>();
  for (const [key, expiresAt] of cache) if (expiresAt <= nowMs) cache.delete(key);
  if (cache.has(nonce)) return false;
  cache.set(nonce, nowMs + NONCE_TTL_MS);
  while (cache.size > NONCE_CACHE_LIMIT_PER_DEVICE) cache.delete(cache.keys().next().value!);
  usedNonceExpiryByDevice.set(deviceId, cache);
  return true;
}

function isFreshTimestamp(timestamp: string, nowMs: number) {
  const timestampMs = Date.parse(timestamp);
  return Number.isFinite(timestampMs) && Math.abs(nowMs - timestampMs) <= AUTH_WINDOW_MS;
}

function pathWithQuery(request: http.IncomingMessage) {
  const parsed = new URL(request.url ?? '/', 'http://127.0.0.1');
  return `${parsed.pathname}${parsed.search}`;
}

function readHeader(headers: http.IncomingHttpHeaders, key: string) {
  const value = headers[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function failure(error: CompanionRequestAuthFailure['error'], status_code: 401 | 409) {
  return { error, ok: false as const, status_code };
}

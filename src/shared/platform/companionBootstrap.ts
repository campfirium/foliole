import { registerPlugin } from '@capacitor/core';

import type {
  NativeCompanionBootstrapPayload,
  NativeCompanionBootstrapState
} from '../../../lib/platform/nativeCompanionContract';

import {
  getCompanionRuntimeCapability,
  requireAvailableCompanionRuntime,
  requireCompanionNativePlugin
} from './companionRuntimeCapabilities';

const WEB_PREVIEW_DATABASE_NAME = 'foliole-companion-preview.db';

interface CompanionBootstrapPlugin {
  loadBootstrap(): Promise<NativeCompanionBootstrapPayload>;
}

const FolioleCompanionBootstrap = registerPlugin<CompanionBootstrapPlugin>('FolioleCompanionBootstrap');
let nativeBootstrapPromise: Promise<NativeCompanionBootstrapState> | null = null;

function normalizeCompanionBootstrapState(value: unknown): NativeCompanionBootstrapPayload | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const rawState = value as Record<string, unknown>;
  const { booted_at, database_path, database_ready, host_name, runtime_kind } = rawState;
  if (typeof booted_at !== 'string' || !booted_at.trim()) {
    return null;
  }
  if (database_path !== undefined && database_path !== null && typeof database_path !== 'string') {
    return null;
  }
  if (typeof database_ready !== 'boolean') {
    return null;
  }
  if (typeof host_name !== 'string' || !host_name.trim()) {
    return null;
  }
  if (runtime_kind !== 'android-capacitor' && runtime_kind !== 'ios-capacitor' && runtime_kind !== 'web-preview') {
    return null;
  }

  return {
    booted_at,
    database_path: typeof database_path === 'string' ? database_path : null,
    database_ready,
    host_name: host_name.trim(),
    runtime_kind
  };
}

function createWebPreviewBootstrapState(): NativeCompanionBootstrapState {
  return {
    booted_at: new Date().toISOString(),
    database_path: WEB_PREVIEW_DATABASE_NAME,
    database_ready: false,
    device_id: 'web-preview',
    device_name: 'Web preview',
    host_name: 'Web preview',
    runtime_kind: 'web-preview'
  };
}

/** The phone started, but its library could not be upgraded or opened. */
export class CompanionLibraryOpenError extends Error {
  readonly newerVersion: boolean;

  constructor(readonly hostName: string, cause: unknown) {
    super(cause instanceof Error && cause.message.trim() ? cause.message : String(cause), { cause });
    this.name = 'CompanionLibraryOpenError';
    this.newerVersion = (cause as { reason?: unknown } | null)?.reason === 'newer-version';
  }
}

export function isNativeCompanionRuntime() {
  const runtime = getCompanionRuntimeCapability();
  return runtime.kind !== 'web-preview' && runtime.kind !== 'native-unavailable';
}

async function initializeNativeCompanionBootstrapState() {
  requireCompanionNativePlugin('bootstrap', 'FolioleCompanionBootstrap');
  if (getCompanionRuntimeCapability().kind === 'ios-native') {
    const { resumeIosCompanionAppDataReset } = await import('./companion/runtime/iosCompanionAppDataReset');
    await resumeIosCompanionAppDataReset();
  }
  const result = normalizeCompanionBootstrapState(await FolioleCompanionBootstrap.loadBootstrap());
  if (!result) {
    throw new Error('Native companion bootstrap returned an invalid payload.');
  }
  const { initializeIosCompanionDatabase } = await import('./companion/runtime/iosCompanionDatabaseBootstrap');
  try { return await initializeIosCompanionDatabase(result); }
  catch (error) { throw new CompanionLibraryOpenError(result.host_name, error); }
}

export async function loadCompanionBootstrapState(): Promise<NativeCompanionBootstrapState> {
  const runtime = requireAvailableCompanionRuntime('bootstrap');
  if (runtime.kind === 'web-preview') {
    return createWebPreviewBootstrapState();
  }
  if (runtime.kind !== 'android-native' && runtime.kind !== 'ios-native' && runtime.kind !== 'browser-preview') {
    throw new Error('Native companion bootstrap is unavailable.');
  }
  nativeBootstrapPromise ??= initializeNativeCompanionBootstrapState();
  return nativeBootstrapPromise;
}

export { normalizeCompanionBootstrapState };

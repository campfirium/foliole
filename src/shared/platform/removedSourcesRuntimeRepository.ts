import type { WorkspaceRemovedSearchEntry } from '../../../lib/core/database/workspaceRemovedSearchEntry';
import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type {
  NativeRemovedSourceDocument,
  NativeRestoreRemovedSourceResult,
  NativeRemovedSourceEntry,
  NativeRemovedSourcesResult
} from '../../../lib/platform/nativeRemovedSourcesContract';

import { getRuntimeInvoke } from './runtimeInvoke';

export type RuntimeRemovedSourceEntry = WorkspaceRemovedSearchEntry;

export interface RuntimeRemovedSourcesResult {
  entries: RuntimeRemovedSourceEntry[];
  /** Set when the library changed after this list was read; a visible panel re-reads it. */
  isStale?: boolean;
  loadedAt: string;
}

export interface RuntimeRemovedSourceDocument {
  content: string | null;
  contentPreview: string | null;
}

let cachedRemovedSources: RuntimeRemovedSourcesResult = { entries: [], loadedAt: '' };
let loadPromise: Promise<RuntimeRemovedSourcesResult> | null = null;
const listeners = new Set<() => void>();

function emitRemovedSourcesChange() {
  listeners.forEach((listener) => listener());
}

export function getCachedRuntimeRemovedSources() {
  return cachedRemovedSources;
}

export function subscribeRuntimeRemovedSources(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function titleFromSourcePath(sourcePath: string) {
  const fileName = sourcePath.split(/[\\/]/).pop()?.trim() || sourcePath;
  return fileName.replace(/\.(md|markdown|html|txt)$/i, '').trim() || fileName;
}

function toRuntimeEntry(entry: NativeRemovedSourceEntry): RuntimeRemovedSourceEntry {
  return {
    content: entry.content,
    contentPreview: entry.content_preview,
    deletedAt: entry.deleted_at,
    firstSeenAt: entry.first_seen_at,
    hasSourceUpdate: entry.has_source_update,
    id: `${entry.rule_id}:${entry.source_path}`,
    lastImportedAt: entry.last_imported_at,
    lastNodeId: entry.last_node_id,
    ruleId: entry.rule_id,
    sourcePath: entry.source_path,
    title: entry.title.trim() || titleFromSourcePath(entry.source_path)
  };
}

/** Marks the cached list outdated without reading anything; the panel re-reads it only while visible. */
export function invalidateRuntimeRemovedSources() {
  if (!cachedRemovedSources.loadedAt || cachedRemovedSources.isStale) {
    return;
  }
  cachedRemovedSources = { ...cachedRemovedSources, isStale: true };
  emitRemovedSourcesChange();
}

/** Re-reads removed Readwise sources inside the main process so search and previews stay current. No bodies are returned. */
export async function refreshRuntimeRemovedSourceCaches(): Promise<void> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return;
  }
  await runtimeInvoke(NATIVE_COMMANDS.refreshRemovedSourceCaches);
}

/** Body of a single removed source, read when it is selected. */
export async function loadRuntimeRemovedSourceDocument(
  entry: Pick<RuntimeRemovedSourceEntry, 'ruleId' | 'sourcePath'>
): Promise<RuntimeRemovedSourceDocument | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  const result = await runtimeInvoke(NATIVE_COMMANDS.loadRemovedSourceDocument, {
    rule_id: entry.ruleId,
    source_path: entry.sourcePath
  }) as NativeRemovedSourceDocument | null;
  return result ? { content: result.content, contentPreview: result.content_preview } : null;
}

export async function loadRuntimeRemovedSources(): Promise<RuntimeRemovedSourcesResult> {
  if (loadPromise) {
    return loadPromise;
  }
  loadPromise = refreshRuntimeRemovedSources().finally(() => {
    loadPromise = null;
  });
  return loadPromise;
}

export async function refreshRuntimeRemovedSources(): Promise<RuntimeRemovedSourcesResult> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    cachedRemovedSources = { entries: [], loadedAt: new Date().toISOString() };
    emitRemovedSourcesChange();
    return cachedRemovedSources;
  }
  const result = await runtimeInvoke(NATIVE_COMMANDS.loadRemovedSources) as NativeRemovedSourcesResult | null;
  cachedRemovedSources = {
    entries: Array.isArray(result?.entries) ? result.entries.map(toRuntimeEntry) : [],
    loadedAt: result?.loaded_at ?? new Date().toISOString()
  };
  emitRemovedSourcesChange();
  return cachedRemovedSources;
}

export async function restoreRuntimeRemovedSource(entry: Pick<RuntimeRemovedSourceEntry, 'ruleId' | 'sourcePath'>) {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.restoreRemovedSource, {
    rule_id: entry.ruleId,
    source_path: entry.sourcePath
  }) as Promise<NativeRestoreRemovedSourceResult | null>;
}

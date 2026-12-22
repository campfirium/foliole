import type { NativeReadwiseBookEpubProgressEvent } from '../../../lib/platform/nativeReadwiseContract';

import { getElectronAPI } from './electronApi';

export interface RuntimeReadwiseBookEpubProgressEvent {
  detail: string;
  nodeId: string;
  phase: NativeReadwiseBookEpubProgressEvent['phase'];
  progress: number;
}

function isReadwiseBookEpubProgressEvent(value: unknown): value is NativeReadwiseBookEpubProgressEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const payload = value as Record<string, unknown>;
  return (
    typeof payload.detail === 'string' &&
    typeof payload.node_id === 'string' &&
    typeof payload.progress === 'number' &&
    (payload.phase === 'getting_original' ||
      payload.phase === 'downloading_epub' ||
      payload.phase === 'reading_epub' ||
      payload.phase === 'locating_highlights' ||
      payload.phase === 'saving' ||
      payload.phase === 'importing_epub' ||
      payload.phase === 'placing_highlights' ||
      payload.phase === 'completed' ||
      payload.phase === 'failed')
  );
}

export function onRuntimeReadwiseBookEpubProgress(
  handler: (payload: RuntimeReadwiseBookEpubProgressEvent) => void
): (() => void) | null {
  const bridge = getElectronAPI();
  if (!bridge?.onReadwiseBookEpubProgress) {
    return null;
  }
  return bridge.onReadwiseBookEpubProgress((payload) => {
    const normalized = {
      detail: payload.detail,
      node_id: payload.nodeId,
      phase: payload.phase,
      progress: payload.progress
    };
    if (!isReadwiseBookEpubProgressEvent(normalized)) {
      return;
    }
    handler({
      detail: normalized.detail,
      nodeId: normalized.node_id,
      phase: normalized.phase,
      progress: normalized.progress
    });
  });
}

import { useEffect, useState } from 'react';

import type { NativeNodePdfCompressionSource } from '../../../../lib/platform/nativePdfCompressContract';
import { resolveRuntimeAttachmentResource } from '../../../shared/platform/attachmentResources';
import { loadNodePdfCompressionSource } from '../../../shared/platform/desktop/pdfCompressActions';

import { PDF_COMPRESS_MODES, type PdfCompressMode, type PdfCompressOutcome } from './pdfCompressEngine';
import { outcomeUsable } from './pdfCompressTierView';
import { startPdfCompression, type PdfCompressRun } from './pdfCompressWorkerClient';

/** A finished tier; bytes are kept only when the tier can be applied, so unusable results free their memory. */
export type PdfCompressTierResult = Omit<PdfCompressOutcome, 'bytes'> & { bytes: Uint8Array | null; sizeBytes: number };

export type PdfCompressTierState =
  | { status: 'computing' }
  /** The topic already holds a compressed copy; compressing its images again would only lose more quality. */
  | { status: 'compressed' }
  | { status: 'failed' }
  | { outcome: PdfCompressTierResult; status: 'ready' };

export type PdfCompressSource = Extract<NativeNodePdfCompressionSource, { status: 'ready' }>;

export type PdfCompressSession =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | {
      /** The preview streams the original from its attachment URL; the page never holds its bytes. */
      originalUrl: string;
      source: PdfCompressSource;
      status: 'ready';
      tiers: Record<PdfCompressMode, PdfCompressTierState>;
    };

const COMPUTING: Record<PdfCompressMode, PdfCompressTierState> = {
  smaller: { status: 'computing' },
  textOnly: { status: 'computing' }
};

const COMPRESSED_COMPUTING: Record<PdfCompressMode, PdfCompressTierState> = {
  smaller: { status: 'compressed' },
  textOnly: { status: 'computing' }
};

/** The image-free tier first, image downsampling last; a compressed topic only offers dropping its images. */
function computeOrder(source: PdfCompressSource): readonly PdfCompressMode[] {
  return source.has_original_backup ? ['textOnly'] : ['textOnly', 'smaller'];
}

async function loadOriginal(nodeId: string) {
  const source = await loadNodePdfCompressionSource(nodeId);
  if (source.status !== 'ready') return null;
  const resolution = await resolveRuntimeAttachmentResource(`asset://${source.storage_key}`);
  if (resolution?.status !== 'ready' || !resolution.resource_url) return null;
  const response = await fetch(resolution.resource_url);
  if (!response.ok) return null;
  return { buffer: await response.arrayBuffer(), originalUrl: resolution.resource_url, source };
}

export function toTierResult(outcome: PdfCompressOutcome, mode: PdfCompressMode, originalBytes: number): PdfCompressTierResult {
  const result = { ...outcome, sizeBytes: outcome.bytes.length };
  return outcomeUsable(result, mode, originalBytes) ? result : { ...result, bytes: null };
}

/**
 * Computes every tier in one worker that owns the original. Applicable results are reused directly on apply;
 * closing the panel stops the worker and drops all bytes.
 */
export function usePdfCompressSession(nodeId: string | null) {
  const [session, setSession] = useState<PdfCompressSession>({ status: 'loading' });

  useEffect(() => {
    if (!nodeId) return undefined;
    let active = true;
    let run: PdfCompressRun | null = null;
    setSession({ status: 'loading' });

    const start = async () => {
      const loaded = await loadOriginal(nodeId).catch(() => null);
      if (!active) return;
      if (!loaded) {
        setSession({ status: 'unavailable' });
        return;
      }
      const originalBytes = loaded.source.size_bytes;
      const initialTiers = loaded.source.has_original_backup ? COMPRESSED_COMPUTING : COMPUTING;
      setSession({ originalUrl: loaded.originalUrl, source: loaded.source, status: 'ready', tiers: initialTiers });
      run = startPdfCompression(loaded.buffer, computeOrder(loaded.source), (message) => {
        if (!active) return;
        const tier: PdfCompressTierState = message.ok
          ? { outcome: toTierResult(message.outcome, message.mode, originalBytes), status: 'ready' }
          : { status: 'failed' };
        setSession((current) => {
          if (current.status !== 'ready') return current;
          if (tier.status === 'ready' && tier.outcome.blockedReason) {
            const blocked = Object.fromEntries(PDF_COMPRESS_MODES.map((m) => [m, tier])) as Record<PdfCompressMode, PdfCompressTierState>;
            return { ...current, tiers: blocked };
          }
          return { ...current, tiers: { ...current.tiers, [message.mode]: tier } };
        });
      });
    };
    void start();

    return () => {
      active = false;
      run?.cancel();
    };
  }, [nodeId]);

  return session;
}

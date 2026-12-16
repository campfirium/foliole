import { useEffect, useState } from 'react';

import type { NativeNodePdfCompressionSource } from '../../../../lib/platform/nativePdfCompressContract';
import { resolveRuntimeAttachmentResource } from '../../../shared/platform/attachmentResources';
import { loadNodePdfCompressionSource } from '../../../shared/platform/desktop/pdfCompressActions';

import { PDF_COMPRESS_MODES, type PdfCompressMode, type PdfCompressOutcome } from './pdfCompressEngine';
import { startPdfCompression, type PdfCompressRun } from './pdfCompressWorkerClient';

export type PdfCompressTierState =
  | { status: 'computing' }
  | { status: 'failed' }
  | { outcome: PdfCompressOutcome; status: 'ready' };

export type PdfCompressSource = Extract<NativeNodePdfCompressionSource, { status: 'ready' }>;

export type PdfCompressSession =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | {
      original: Uint8Array;
      source: PdfCompressSource;
      status: 'ready';
      tiers: Record<PdfCompressMode, PdfCompressTierState>;
    };

const COMPUTING: Record<PdfCompressMode, PdfCompressTierState> = {
  optimize: { status: 'computing' },
  smaller: { status: 'computing' },
  textOnly: { status: 'computing' }
};

/** Run fast, image-free tiers first so large books stay within one worker's memory budget at a time. */
const COMPUTE_ORDER: readonly PdfCompressMode[] = ['optimize', 'textOnly', 'smaller'];

async function loadOriginal(nodeId: string) {
  const source = await loadNodePdfCompressionSource(nodeId);
  if (source.status !== 'ready') return null;
  const resolution = await resolveRuntimeAttachmentResource(`asset://${source.storage_key}`);
  if (resolution?.status !== 'ready' || !resolution.resource_url) return null;
  const response = await fetch(resolution.resource_url);
  if (!response.ok) return null;
  return { original: new Uint8Array(await response.arrayBuffer()), source };
}

/**
 * Computes each tier sequentially in a dedicated worker (fast lossless tiers first, image downsampling last).
 * Finished bytes are reused directly on apply; closing the panel cancels the active worker and drops all bytes.
 */
export function usePdfCompressSession(nodeId: string | null) {
  const [session, setSession] = useState<PdfCompressSession>({ status: 'loading' });

  useEffect(() => {
    if (!nodeId) return undefined;
    let active = true;
    let activeRun: PdfCompressRun | null = null;
    setSession({ status: 'loading' });

    const runAll = async () => {
      const loaded = await loadOriginal(nodeId).catch(() => null);
      if (!active) return;
      if (!loaded) {
        setSession({ status: 'unavailable' });
        return;
      }
      setSession({ ...loaded, status: 'ready', tiers: COMPUTING });
      for (const mode of COMPUTE_ORDER) {
        if (!active) return;
        const run = startPdfCompression(loaded.original, mode);
        activeRun = run;
        const tier: PdfCompressTierState = await run.result
          .then((outcome): PdfCompressTierState => ({ outcome, status: 'ready' }))
          .catch((): PdfCompressTierState => ({ status: 'failed' }));
        activeRun = null;
        if (!active) return;
        setSession((current) => {
          if (current.status !== 'ready') return current;
          if (tier.status === 'ready' && tier.outcome.blockedReason) {
            const blocked = Object.fromEntries(PDF_COMPRESS_MODES.map((m) => [m, tier])) as Record<PdfCompressMode, PdfCompressTierState>;
            return { ...current, tiers: blocked };
          }
          return { ...current, tiers: { ...current.tiers, [mode]: tier } };
        });
        if (tier.status === 'ready' && tier.outcome.blockedReason) return;
      }
    };
    void runAll();

    return () => {
      active = false;
      activeRun?.cancel();
    };
  }, [nodeId]);

  return session;
}

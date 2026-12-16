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
  dpi100: { status: 'computing' },
  dpi200: { status: 'computing' },
  textOnly: { status: 'computing' }
};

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
 * Opening the panel computes all three choices at once in workers. The finished bytes are the ones
 * applied, so nothing runs twice; closing the panel stops the workers and drops the bytes.
 */
export function usePdfCompressSession(nodeId: string | null) {
  const [session, setSession] = useState<PdfCompressSession>({ status: 'loading' });

  useEffect(() => {
    if (!nodeId) return undefined;
    let active = true;
    const runs: PdfCompressRun[] = [];
    setSession({ status: 'loading' });
    void loadOriginal(nodeId).catch(() => null).then((loaded) => {
      if (!active) return;
      if (!loaded) {
        setSession({ status: 'unavailable' });
        return;
      }
      setSession({ ...loaded, status: 'ready', tiers: COMPUTING });
      for (const mode of PDF_COMPRESS_MODES) {
        const run = startPdfCompression(loaded.original, mode);
        runs.push(run);
        const settle = (tier: PdfCompressTierState) => {
          if (!active) return;
          setSession((current) => current.status === 'ready'
            ? { ...current, tiers: { ...current.tiers, [mode]: tier } }
            : current);
        };
        run.result.then((outcome) => settle({ outcome, status: 'ready' }), () => settle({ status: 'failed' }));
      }
    });
    return () => {
      active = false;
      for (const run of runs) run.cancel();
    };
  }, [nodeId]);

  return session;
}

import { useEffect, useRef, useState } from 'react';

import type { NativeUsedAttachment } from '../../../../lib/platform/nativeAttachmentListContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { resolveRuntimeAttachmentResource } from '../../../shared/platform/attachmentResources';
import { applyAttachmentPdfCompression } from '../../../shared/platform/desktop/attachmentListActions';
import { pdfOriginalFolderFor } from '../../../shared/platform/desktop/pdfCompressActions';
import type { PdfCompressMode, PdfCompressOutcome } from '../../pdf/compress/pdfCompressEngine';
import { startPdfCompression, type PdfCompressRun } from '../../pdf/compress/pdfCompressWorkerClient';

import {
  runBatchPdfCompress, type BatchCompressDeps, type BatchCompressProgress, type BatchCompressReport
} from './batchPdfCompress';

async function readAttachment(storageKey: string) {
  const resolution = await resolveRuntimeAttachmentResource(`asset://${storageKey}`);
  if (resolution?.status !== 'ready' || !resolution.resource_url) return null;
  const response = await fetch(resolution.resource_url);
  return response.ok ? await response.arrayBuffer() : null;
}

/** One worker per file; the page holds one original at a time and drops it once the file is done. */
function compressInWorker(file: NativeUsedAttachment, mode: PdfCompressMode) {
  let run: PdfCompressRun | null = null;
  let cancelled = false;
  let settle: (outcome: PdfCompressOutcome | null) => void = () => {};
  const done = new Promise<PdfCompressOutcome | null>((resolve) => { settle = resolve; });
  void readAttachment(file.storage_key).catch(() => null).then((buffer) => {
    if (cancelled || !buffer) return settle(null);
    run = startPdfCompression(buffer, [mode], (message) => settle(message.ok ? message.outcome : null));
    void run.done.then(() => settle(null));
  });
  return {
    cancel() {
      cancelled = true;
      run?.cancel();
      settle(null);
    },
    done
  };
}

export type BatchCompressState =
  | { status: 'idle' }
  | { progress: BatchCompressProgress | null; status: 'running' }
  | { report: BatchCompressReport; status: 'finished' };

export function useBatchPdfCompress(onFinished: () => void) {
  const { locale } = useLocalization();
  const [state, setState] = useState<BatchCompressState>({ status: 'idle' });
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  const start = (files: readonly NativeUsedAttachment[], mode: PdfCompressMode) => {
    const deps: BatchCompressDeps = {
      apply: (file, bytes) => applyAttachmentPdfCompression({ bytes, originalFolder: pdfOriginalFolderFor(locale), storageKey: file.storage_key }),
      compress: compressInWorker
    };
    setState({ progress: null, status: 'running' });
    const run = runBatchPdfCompress(files, mode, deps, (progress) => setState({ progress, status: 'running' }));
    stopRef.current = run.stop;
    void run.done.then((report) => {
      stopRef.current = null;
      setState({ report, status: 'finished' });
      onFinished();
    });
  };

  return {
    state,
    start,
    stop: () => stopRef.current?.(),
    dismiss: () => setState({ status: 'idle' })
  };
}

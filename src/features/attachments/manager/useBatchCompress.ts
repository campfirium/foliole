import { useEffect, useRef, useState } from 'react';

import type { NativeUsedAttachment } from '../../../../lib/platform/nativeAttachmentListContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { resolveRuntimeAttachmentResource } from '../../../shared/platform/attachmentResources';
import { applyAttachmentImageCompression, applyAttachmentPdfCompression } from '../../../shared/platform/desktop/attachmentListActions';
import { pdfOriginalFolderFor } from '../../../shared/platform/desktop/pdfCompressActions';
import type { PdfCompressMode } from '../../pdf/compress/pdfCompressEngine';
import { startPdfCompression, type PdfCompressRun } from '../../pdf/compress/pdfCompressWorkerClient';

import {
  pdfCompressResult, runBatchCompress, type BatchCompressDeps, type BatchCompressProgress, type BatchCompressReport,
  type BatchCompressResult
} from './batchCompress';
import { compressImageBytes, isAnimatedImage, isCompressibleImage } from './imageCompress';

async function readAttachment(storageKey: string) {
  const resolution = await resolveRuntimeAttachmentResource(`asset://${storageKey}`);
  if (resolution?.status !== 'ready' || !resolution.resource_url) return null;
  const response = await fetch(resolution.resource_url);
  return response.ok ? await response.arrayBuffer() : null;
}

/** One worker per PDF; the page holds one original at a time and drops it once the file is done. */
function compressPdfInWorker(file: NativeUsedAttachment, mode: PdfCompressMode) {
  let run: PdfCompressRun | null = null;
  let cancelled = false;
  let settle: (result: BatchCompressResult) => void = () => {};
  const done = new Promise<BatchCompressResult>((resolve) => { settle = resolve; });
  void readAttachment(file.storage_key).catch(() => null).then((buffer) => {
    if (cancelled || !buffer) return settle({ skip: 'failed' });
    run = startPdfCompression(buffer, [mode], (message) => settle(pdfCompressResult(message.ok ? message.outcome : null, mode)));
    void run.done.then(() => settle({ skip: 'failed' }));
  });
  return {
    cancel() {
      cancelled = true;
      run?.cancel();
      settle({ skip: 'failed' });
    },
    done
  };
}

async function compressImage(file: NativeUsedAttachment): Promise<BatchCompressResult> {
  if (!isCompressibleImage(file.storage_key)) return { skip: 'unsupported' };
  const buffer = await readAttachment(file.storage_key);
  if (buffer && isAnimatedImage(buffer)) return { skip: 'unsupported' };
  const bytes = buffer ? await compressImageBytes(buffer).catch(() => null) : null;
  return bytes ? { bytes } : { skip: 'failed' };
}

function compressFile(file: NativeUsedAttachment, mode: PdfCompressMode) {
  return file.kind === 'pdf' ? compressPdfInWorker(file, mode) : { cancel() {}, done: compressImage(file) };
}

export type BatchCompressState =
  | { status: 'idle' }
  | { progress: BatchCompressProgress | null; status: 'running' }
  | { report: BatchCompressReport; status: 'finished' };

export function useBatchCompress(onFinished: () => void) {
  const { locale } = useLocalization();
  const [state, setState] = useState<BatchCompressState>({ status: 'idle' });
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  const start = (files: readonly NativeUsedAttachment[], mode: PdfCompressMode) => {
    const deps: BatchCompressDeps = {
      apply: (file, bytes) => {
        const args = { bytes, originalFolder: pdfOriginalFolderFor(locale), storageKey: file.storage_key };
        return file.kind === 'pdf' ? applyAttachmentPdfCompression(args) : applyAttachmentImageCompression(args);
      },
      compress: compressFile
    };
    setState({ progress: null, status: 'running' });
    const run = runBatchCompress(files, mode, deps, (progress) => setState({ progress, status: 'running' }));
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

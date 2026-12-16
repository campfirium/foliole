import { describe, expect, it, vi } from 'vitest';

import type { NativeUsedAttachment } from '../../../../lib/platform/nativeAttachmentListContract';
import type { PdfCompressOutcome } from '../../pdf/compress/pdfCompressEngine';

import { runBatchPdfCompress, type BatchCompressDeps } from './batchPdfCompress';

const pdf = (storage_key: string, size_bytes: number, already_compressed = false): NativeUsedAttachment => ({
  already_compressed, kind: 'pdf', name: `${storage_key}.pdf`, size_bytes, storage_key, topics: []
});
const outcome = (size: number, extra: Partial<PdfCompressOutcome> = {}): PdfCompressOutcome => ({
  bytes: new Uint8Array(size), hadInvisibleText: false, hasText: true, imagePages: [], imagesChanged: 1, pageCount: 1,
  stats: { alreadyBelowTargetCount: 0, colorGrayBytes: 0, imageCount: 1, keptOriginalCount: 0, monochromeBytes: 0, monochromeCount: 0, textPageCount: 1 },
  ...extra
});

describe('batch PDF compression', () => {
  it('replaces files that shrink and reports why the others were left alone', async () => {
    const outcomes: Record<string, PdfCompressOutcome | null> = {
      a: outcome(40), b: outcome(120), c: outcome(10, { hasText: false }), d: outcome(10, { blockedReason: 'signed' }), e: null, f: outcome(30)
    };
    const apply = vi.fn<BatchCompressDeps['apply']>(async (file) => (file.storage_key === 'f'
      ? { status: 'editing' }
      : { original_path: `/Downloads/${file.name}`, status: 'applied', storage_key: 'new.pdf' }));
    const deps: BatchCompressDeps = { apply, compress: (file) => ({ cancel() {}, done: Promise.resolve(outcomes[file.storage_key] ?? null) }) };
    const files = ['a', 'b', 'c', 'd', 'e', 'f'].map((key) => pdf(key, 100));
    const report = await runBatchPdfCompress(files, 'textOnly', deps, () => {}).done;
    expect(report).toMatchObject({ compressed: 1, freedBytes: 60, originalPath: '/Downloads/a.pdf', stopped: false });
    expect(report.skipped.map((entry) => entry.reason)).toEqual(['notSmaller', 'noText', 'protected', 'failed', 'editing']);
    expect(apply.mock.calls.map(([file]) => file.storage_key)).toEqual(['a', 'f']);
  });

  it('skips already compressed PDFs when compressing images, but still offers text-only', async () => {
    const compress = vi.fn<BatchCompressDeps['compress']>(() => ({ cancel() {}, done: Promise.resolve(outcome(10)) }));
    const apply: BatchCompressDeps['apply'] = async () => ({ original_path: '/o.pdf', status: 'applied', storage_key: 'n.pdf' });
    const smaller = await runBatchPdfCompress([pdf('a', 100, true)], 'smaller', { apply, compress }, () => {}).done;
    expect(smaller.skipped).toEqual([{ name: 'a.pdf', reason: 'alreadyCompressed' }]);
    expect(compress).not.toHaveBeenCalled();
    const textOnly = await runBatchPdfCompress([pdf('a', 100, true)], 'textOnly', { apply, compress }, () => {}).done;
    expect(textOnly.compressed).toBe(1);
  });

  it('stops after the current file and keeps what is already done', async () => {
    let release: (value: PdfCompressOutcome | null) => void = () => {};
    const cancel = vi.fn(() => release(null));
    const deps: BatchCompressDeps = {
      apply: async () => ({ original_path: '/o.pdf', status: 'applied', storage_key: 'n.pdf' }),
      compress: (file) => (file.storage_key === 'a'
        ? { cancel() {}, done: Promise.resolve(outcome(10)) }
        : { cancel, done: new Promise((resolve) => { release = resolve; }) })
    };
    const progress: number[] = [];
    const run = runBatchPdfCompress([pdf('a', 100), pdf('b', 100), pdf('c', 100)], 'smaller', deps, (step) => {
      progress.push(step.index);
      if (step.index === 2) queueMicrotask(() => run.stop());
    });
    const report = await run.done;
    expect(cancel).toHaveBeenCalled();
    expect(progress).toEqual([1, 2]);
    expect(report).toMatchObject({ compressed: 1, stopped: true, skipped: [] });
  });
});

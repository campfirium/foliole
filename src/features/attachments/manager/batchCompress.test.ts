import { describe, expect, it, vi } from 'vitest';

import type { NativeUsedAttachment } from '../../../../lib/platform/nativeAttachmentListContract';
import type { PdfCompressOutcome } from '../../pdf/compress/pdfCompressEngine';

import { pdfCompressResult, runBatchCompress, type BatchCompressDeps, type BatchCompressResult } from './batchCompress';
import { isAnimatedImage, isCompressibleImage } from './imageCompress';

const file = (storage_key: string, size_bytes: number, kind: 'pdf' | 'image' = 'pdf', already_compressed = false): NativeUsedAttachment => ({
  already_compressed, kind, name: storage_key, size_bytes, storage_key, topics: []
});
const bytes = (size: number): BatchCompressResult => ({ bytes: new Uint8Array(size) });
const outcome = (extra: Partial<PdfCompressOutcome> = {}): PdfCompressOutcome => ({
  bytes: new Uint8Array(10), hadInvisibleText: false, hasText: true, imagePages: [], imagesChanged: 1, pageCount: 1,
  stats: { alreadyBelowTargetCount: 0, colorGrayBytes: 0, imageCount: 1, keptOriginalCount: 0, monochromeBytes: 0, monochromeCount: 0, textPageCount: 1 },
  ...extra
});
const applied: BatchCompressDeps['apply'] = async (entry) => ({ original_path: `/Downloads/${entry.name}`, status: 'applied', storage_key: 'new' });

describe('batch compression', () => {
  it('replaces PDFs and images that shrink and reports why the others were left alone', async () => {
    const results: Record<string, BatchCompressResult> = {
      'a.pdf': bytes(40), 'b.pdf': bytes(120), 'c.pdf': { skip: 'noText' }, 'd.jpg': bytes(30), 'e.gif': { skip: 'unsupported' }, 'f.png': bytes(20)
    };
    const apply = vi.fn<BatchCompressDeps['apply']>(async (entry) => (entry.storage_key === 'f.png' ? { status: 'editing' } : applied(entry, new Uint8Array())));
    const deps: BatchCompressDeps = { apply, compress: (entry) => ({ cancel() {}, done: Promise.resolve(results[entry.storage_key]!) }) };
    const files = [file('a.pdf', 100), file('b.pdf', 100), file('c.pdf', 100), file('d.jpg', 100, 'image'), file('e.gif', 100, 'image'), file('f.png', 100, 'image')];
    const report = await runBatchCompress(files, 'textOnly', deps, () => {}).done;
    expect(report).toMatchObject({ compressed: 2, freedBytes: 130, originalPath: '/Downloads/d.jpg', stopped: false });
    expect(report.skipped.map((entry) => entry.reason)).toEqual(['notSmaller', 'noText', 'unsupported', 'editing']);
    expect(apply.mock.calls.map(([entry]) => entry.storage_key)).toEqual(['a.pdf', 'd.jpg', 'f.png']);
  });

  it('skips already compressed PDFs when compressing images, but still offers text-only, and never skips images for it', async () => {
    const compress = vi.fn<BatchCompressDeps['compress']>(() => ({ cancel() {}, done: Promise.resolve(bytes(10)) }));
    const smaller = await runBatchCompress([file('a.pdf', 100, 'pdf', true), file('p.jpg', 100, 'image', true)], 'smaller', { apply: applied, compress }, () => {}).done;
    expect(smaller.skipped).toEqual([{ name: 'a.pdf', reason: 'alreadyCompressed' }]);
    expect(smaller.compressed).toBe(1);
    const textOnly = await runBatchCompress([file('a.pdf', 100, 'pdf', true)], 'textOnly', { apply: applied, compress }, () => {}).done;
    expect(textOnly.compressed).toBe(1);
  });

  it('turns a PDF tier into a verdict', () => {
    expect(pdfCompressResult(null, 'smaller')).toEqual({ skip: 'failed' });
    expect(pdfCompressResult(outcome({ blockedReason: 'encrypted' }), 'smaller')).toEqual({ skip: 'protected' });
    expect(pdfCompressResult(outcome({ hasText: false }), 'textOnly')).toEqual({ skip: 'noText' });
    expect(pdfCompressResult(outcome({ hasText: false }), 'smaller')).toHaveProperty('bytes');
  });

  it('stops after the current file and keeps what is already done', async () => {
    let release: (value: BatchCompressResult) => void = () => {};
    const cancel = vi.fn(() => release({ skip: 'failed' }));
    const deps: BatchCompressDeps = {
      apply: applied,
      compress: (entry) => (entry.storage_key === 'a.pdf'
        ? { cancel() {}, done: Promise.resolve(bytes(10)) }
        : { cancel, done: new Promise<BatchCompressResult>((resolve) => { release = resolve; }) })
    };
    const progress: number[] = [];
    const run = runBatchCompress([file('a.pdf', 100), file('b.pdf', 100), file('c.pdf', 100)], 'smaller', deps, (step) => {
      progress.push(step.index);
      if (step.index === 2) queueMicrotask(() => run.stop());
    });
    const report = await run.done;
    expect(cancel).toHaveBeenCalled();
    expect(progress).toEqual([1, 2]);
    expect(report).toMatchObject({ compressed: 1, stopped: true, skipped: [] });
  });

  it('leaves animated and vector formats alone', () => {
    expect([isCompressibleImage('a.JPG'), isCompressibleImage('b.png'), isCompressibleImage('c.gif'), isCompressibleImage('d.svg')])
      .toEqual([true, true, false, false]);
  });
});

describe('isAnimatedImage', () => {
  const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((part) => (typeof part === 'string' ? [...part].map((char) => char.charCodeAt(0)) : part))).buffer;
  it('spots animated WebP and PNG and lets still ones through', () => {
    expect(isAnimatedImage(bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [0, 0, 0, 0], 'ANIM'))).toBe(true);
    expect(isAnimatedImage(bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8 ', [0, 0, 0, 0]))).toBe(false);
    expect(isAnimatedImage(bytes([0x89], 'PNG', [13, 10, 26, 10], 'IHDR', [0, 0], 'acTL', [0], 'IDAT'))).toBe(true);
    expect(isAnimatedImage(bytes([0x89], 'PNG', [13, 10, 26, 10], 'IHDR', [0, 0], 'IDAT', [0], 'acTL'))).toBe(false);
    expect(isAnimatedImage(bytes([0xff, 0xd8, 0xff]))).toBe(false);
  });
});

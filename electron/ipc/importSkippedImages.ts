import type { NativeTextImportResult } from '../../lib/platform/nativeContract.js';

/** For one chosen Markdown file whose images could not be read, a package with them is the way in. */
export function suggestImagePackage(result: NativeTextImportResult): NativeTextImportResult {
  if (result.source_kind !== 'markdown' || !result.skipped_images) return result;
  return { ...result, skipped_images: result.skipped_images.map(entry => ({
    ...entry,
    suggest_package: entry.images.some(image => image.reason === 'missing' || image.reason === 'unreadable')
  })) };
}

/** The caller receives one result per invocation, so the last one carries every document's skipped images. */
export function withBatchSkippedImages(results: NativeTextImportResult[]) {
  const last = results.at(-1) ?? null;
  const skipped = results.flatMap(result => result.skipped_images ?? []);
  return last && skipped.length ? { ...last, skipped_images: skipped } : last;
}

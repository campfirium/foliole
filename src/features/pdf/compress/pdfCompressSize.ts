/** "512 KB" below one megabyte, "23.3 MB" above, matching how the panel compares sizes. */
export function formatPdfCompressSize(bytes: number) {
  const megabytes = bytes / (1024 * 1024);
  return megabytes < 1 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${megabytes.toFixed(1)} MB`;
}

/** Below this share saved, a choice cannot be applied: the file would barely change. */
export const PDF_COMPRESS_MIN_SAVING = 0.03;

export function pdfCompressSaving(originalBytes: number, compressedBytes: number) {
  const saved = Math.max(0, originalBytes - compressedBytes);
  const ratio = originalBytes > 0 ? saved / originalBytes : 0;
  return { percent: Math.round(ratio * 100), ratio, saved, worthApplying: ratio >= PDF_COMPRESS_MIN_SAVING };
}

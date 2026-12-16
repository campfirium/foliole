/** "512 KB" below one megabyte, "23.3 MB" above, matching how the panel compares sizes. */
export function formatPdfCompressSize(bytes: number) {
  const megabytes = bytes / (1024 * 1024);
  return megabytes < 1 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${megabytes.toFixed(1)} MB`;
}

/** Lossy tiers below this saving show a modest-saving note rather than being blocked outright. */
export const PDF_COMPRESS_MODEST_SAVING = 0.1;

export function pdfCompressSaving(originalBytes: number, compressedBytes: number) {
  const saved = Math.max(0, originalBytes - compressedBytes);
  const ratio = originalBytes > 0 ? saved / originalBytes : 0;
  return {
    modest: saved > 0 && ratio < PDF_COMPRESS_MODEST_SAVING,
    percent: Math.round(ratio * 100),
    ratio,
    saved,
    smaller: compressedBytes < originalBytes
  };
}

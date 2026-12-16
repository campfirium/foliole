/** "512 KB" below one megabyte, "23.3 MB" above, matching how the panel compares sizes. */
export function formatPdfCompressSize(bytes: number) {
  const megabytes = bytes / (1024 * 1024);
  return megabytes < 1 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${megabytes.toFixed(1)} MB`;
}

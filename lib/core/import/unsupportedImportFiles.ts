const MARKER = 'import_format_unsupported:';

/** Only the message of an error crosses the desktop bridge, so the refused file names travel inside it. */
export function formatUnsupportedImportFiles(names: readonly string[]) {
  return `${MARKER}${JSON.stringify(names)}`;
}

export function readUnsupportedImportFiles(error: unknown): string[] | null {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const start = message.indexOf(MARKER);
  if (start < 0) return null;
  try {
    const names: unknown = JSON.parse(message.slice(start + MARKER.length));
    return Array.isArray(names) ? names.map(String) : [];
  } catch {
    return [];
  }
}

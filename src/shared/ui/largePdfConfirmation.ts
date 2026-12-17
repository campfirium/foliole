import { requestAppConfirmation } from './appConfirmation';

/** Each end's own words for the question asked before downloading a PDF past the size a link brings in by itself. */
export interface LargePdfConfirmationCopy {
  /** With `{size}` in MB. */
  body(size: number): string;
  bodyUnknownSize: string;
  download: string;
  keepLink: string;
  saved: string;
  title: string;
}

/**
 * Asks whether to download a large PDF whose link is already saved. It speaks only of what the download costs, data
 * and time, and that skipping it loses nothing; `bytes` is null when the server did not say.
 */
export function confirmLargePdfDownload(bytes: number | null, copy: LargePdfConfirmationCopy) {
  return requestAppConfirmation({
    cancelLabel: copy.keepLink,
    confirmLabel: copy.download,
    description: [bytes ? copy.body(Math.round(bytes / (1024 * 1024))) : copy.bodyUnknownSize, copy.saved],
    title: copy.title
  });
}

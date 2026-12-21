/** Load error kept by the PDF reader when the library's own copy of the PDF is not on this computer. */
export const PDF_FILE_MISSING_LOAD_ERROR = 'pdf_attachment_file_missing';

const ATTACHMENT_PDF_PREFIX = 'foliole-asset://attachment/';

/**
 * A PDF stored in the library that the attachment protocol cannot find comes back from pdf.js as a "missing"
 * response. That happens after a library or backup is moved to another computer without its Attachments folder,
 * so it gets its own state instead of the raw server response. Other failures keep pdf.js's message.
 */
export function describePdfLoadError(error: Error & { missing?: unknown }, pdfSource: string) {
  if (error.missing === true && pdfSource.startsWith(ATTACHMENT_PDF_PREFIX)) return PDF_FILE_MISSING_LOAD_ERROR;
  return error.message || 'Failed to load PDF document.';
}

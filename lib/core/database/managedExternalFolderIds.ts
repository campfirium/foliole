export const OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID = 'opened-external-documents';
export const READWISE_EXTERNAL_FOLDER_PREFIX = 'readwise-reader-import';

export function isReadwiseExternalFolderId(folderId: string) {
  return folderId.startsWith(`${READWISE_EXTERNAL_FOLDER_PREFIX}-`);
}

/** Opened and Readwise groups are views over other data, never stored external folders. */
export function isManagedExternalFolderId(folderId: string) {
  return folderId === OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID || isReadwiseExternalFolderId(folderId);
}

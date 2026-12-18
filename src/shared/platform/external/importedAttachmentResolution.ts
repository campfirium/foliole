import { invalidateAttachmentResourceResolution } from '../attachmentResources';

/** Drops the cached resolution of a stored attachment once an import has written or replaced its file. */
export function invalidateImportedAttachmentResolution(storageKey: string) {
  invalidateAttachmentResourceResolution(storageKey);
}

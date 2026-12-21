import type { NativeRestoreAttachmentNotice } from './nativeUtilityContract.js';

export function readRestoreAttachmentNotice(value: unknown): NativeRestoreAttachmentNotice | null {
  return value === 'other_computer' || value === 'empty_folder' ? value : null;
}

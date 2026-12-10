import { classifyAttachmentBytes } from '../../lib/platform/attachmentByteClassification.js';

export function hasSupportedImageSignature(bytes: Uint8Array, mimeType: string) {
  return mimeType.startsWith('image/') && classifyAttachmentBytes(bytes) === mimeType;
}

import { completeFolderAttachmentCopy, prepareFolderAttachmentCopy } from '../../../../../lib/core/database/companionFolderAttachmentWork';
import { attachmentSourceVerification } from '../../../../../lib/core/sync/attachmentSourceVerification.js';
import { classifyAttachmentBytes } from '../../../../../lib/platform/attachmentByteClassification';
import { buildCanonicalAttachmentStorageKey } from '../../../../../lib/platform/attachmentResource';
import { remoteImageReferer } from '../../../../../lib/platform/remoteImageReferer';
import { REMOTE_IMAGE_MAX_BYTES, REMOTE_IMAGE_MAX_REDIRECTS } from '../../../../../lib/platform/remoteImageResourceContract';
import { isAllowedRemoteImageHostname } from '../../../../../lib/platform/remoteImageUrlGuard';
import { canonicalImageBytes } from '../../../../../lib/platform/svgSanitizer';
import { requireAvailableCompanionRuntime } from '../../companionRuntimeCapabilities';
import { FolioleCompanionSync } from '../../companionWorkspaceRuntimeRepository';
import { currentCompanionFramedSyncFiles } from '../sync/framed/companionFramedSyncFiles';
import { currentCompanionRequestSyncDatabaseHost } from '../sync/framed/companionRequestSyncDatabaseHost';

function safeUrl(value: string) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      !isAllowedRemoteImageHostname(url.hostname)) throw new Error('remote_image_url_rejected');
  return url.toString();
}

const REDIRECT_STATUSES = [301, 302, 303, 307, 308];

/** An image asked for plainly first; a host that refuses it is asked again with the article page as Referer. */
async function readImageResponse(url: string, pageUrl: string | undefined) {
  const response = await FolioleCompanionSync.readRemoteImageResponse({ url });
  if (response.status >= 200 && response.status < 300 || REDIRECT_STATUSES.includes(response.status)) return response;
  const referer = remoteImageReferer(pageUrl, url);
  return referer ? FolioleCompanionSync.readRemoteImageResponse({ referer, url }) : response;
}

async function downloadImage(sourceUrl: string, pageUrl: string | undefined) {
  let url = safeUrl(sourceUrl);
  for (let redirect = 0; redirect <= REMOTE_IMAGE_MAX_REDIRECTS; redirect += 1) {
    const response = await readImageResponse(url, pageUrl);
    if (REDIRECT_STATUSES.includes(response.status) && response.location) {
      url = safeUrl(new URL(response.location, url).toString());
      continue;
    }
    if (response.status < 200 || response.status >= 300 || !response.bytesBase64) {
      throw new Error('remote_image_download_failed');
    }
    const raw = atob(response.bytesBase64);
    if (!raw.length || raw.length > REMOTE_IMAGE_MAX_BYTES) throw new Error('remote_image_size_rejected');
    return { bytes: Uint8Array.from(raw, (value) => value.charCodeAt(0)), bytesBase64: response.bytesBase64 };
  }
  throw new Error('remote_image_redirect_limit');
}

async function storeCompanionImageBytes(received: Uint8Array<ArrayBuffer>, receivedBase64: string) {
  const bytes = canonicalImageBytes(received) as Uint8Array<ArrayBuffer>;
  const bytesBase64 = bytes === received ? receivedBase64 : encodeBase64(bytes);
  const mimeType = classifyAttachmentBytes(bytes);
  if (!mimeType.startsWith('image/')) throw new Error('remote_image_type_rejected');
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const contentHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const storageKey = buildCanonicalAttachmentStorageKey(contentHash, mimeType);
  if (!storageKey) throw new Error('remote_image_identity_rejected');
  attachmentSourceVerification.invalidate(storageKey);
  const host = await currentCompanionRequestSyncDatabaseHost();
  const files = currentCompanionFramedSyncFiles();
  const stored = await files.exclusive(`attachment-${contentHash}`, async () => {
    await host.write(db => prepareFolderAttachmentCopy(db, storageKey));
    const result = await FolioleCompanionSync.writeImageAttachment({ bytesBase64, contentHash, mimeType, storageKey });
    await host.write(db => db.transaction(tx => completeFolderAttachmentCopy(tx, storageKey)));
    return result;
  });
  return { contentHash, mimeType, sizeBytes: bytes.length, storageKey, storedFile: stored.storedFile };
}

/** `pageUrl` is the article the image belongs to; its origin is the Referer for hosts that refuse hotlinking. */
export async function importCompanionImageResource(sourceUrl: string, pageUrl?: string) {
  requireAvailableCompanionRuntime('remote-image-import');
  const { bytes, bytesBase64 } = await downloadImage(sourceUrl, pageUrl);
  const stored = await storeCompanionImageBytes(bytes, bytesBase64);
  const originalName = decodeURIComponent(new URL(sourceUrl).pathname.split('/').at(-1) ?? '') || stored.storageKey;
  return { ...stored, originalName };
}

function encodeBase64(bytes: Uint8Array) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

/** A picked local image goes through the same identity, copy and sync-availability path as a downloaded one. */
export async function importCompanionLocalImage(file: File) {
  requireAvailableCompanionRuntime('remote-image-import');
  if (file.size > REMOTE_IMAGE_MAX_BYTES) throw new Error('local_image_size_rejected');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!bytes.length || bytes.length > REMOTE_IMAGE_MAX_BYTES) throw new Error('local_image_size_rejected');
  const stored = await storeCompanionImageBytes(bytes, encodeBase64(bytes));
  return { ...stored, originalName: file.name || stored.storageKey };
}

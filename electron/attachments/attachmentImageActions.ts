import fs from 'node:fs/promises';
import path from 'node:path';

import { dialog, nativeImage, type BrowserWindow } from 'electron';

import type {
  NativeCopyAttachmentImageResult,
  NativeExportAttachmentImageResult
} from '../../lib/platform/nativeUtilityContract.js';
import { electronClipboardAccess } from '../clipboardAccess.js';
import { loadAttachmentResourceDescription } from '../database/attachmentResourceDescription.js';
import { loadNodeResourceReferences } from '../database/nodeResources.js';

import { resolveAttachmentFile } from './resourceResolver.js';

function resolveFallbackFileName(attachmentId: string, originalName: string | null, mimeType: string | null) {
  const trimmedName = originalName?.trim() ?? '';
  if (trimmedName) {
    return path.basename(trimmedName);
  }
  if (mimeType === 'image/avif') {
    return `${attachmentId}.avif`;
  }
  if (mimeType === 'image/bmp') {
    return `${attachmentId}.bmp`;
  }
  if (mimeType === 'image/svg+xml') {
    return `${attachmentId}.svg`;
  }
  if (mimeType === 'image/jpeg') {
    return `${attachmentId}.jpg`;
  }
  if (mimeType === 'image/gif') {
    return `${attachmentId}.gif`;
  }
  if (mimeType === 'image/webp') {
    return `${attachmentId}.webp`;
  }
  return `${attachmentId}.png`;
}

function resolveDialogFilters(fileName: string, mimeType: string | null) {
  const extension = path.extname(fileName).replace(/^\./, '').toLowerCase();
  if (extension) {
    return [{ extensions: [extension], name: 'Image files' }];
  }
  if (mimeType === 'image/avif') {
    return [{ extensions: ['avif'], name: 'AVIF images' }];
  }
  if (mimeType === 'image/bmp') {
    return [{ extensions: ['bmp'], name: 'BMP images' }];
  }
  if (mimeType === 'image/svg+xml') {
    return [{ extensions: ['svg'], name: 'SVG images' }];
  }
  if (mimeType === 'image/jpeg') {
    return [{ extensions: ['jpg', 'jpeg'], name: 'JPEG images' }];
  }
  if (mimeType === 'image/gif') {
    return [{ extensions: ['gif'], name: 'GIF images' }];
  }
  if (mimeType === 'image/webp') {
    return [{ extensions: ['webp'], name: 'WebP images' }];
  }
  return [{ extensions: ['png'], name: 'PNG images' }];
}

export async function copyAttachmentImageToClipboard(
  attachmentId: string,
  pngBase64?: string
): Promise<NativeCopyAttachmentImageResult> {
  const description = await loadAttachmentResourceDescription(attachmentId);
  if (!description) return { status: 'not_found' };
  const resolved = await resolveAttachmentFile(description.storageKey);
  if (resolved.status !== 'ready') {
    return { status: resolved.status };
  }

  const image = pngBase64
    ? nativeImage.createFromBuffer(Buffer.from(pngBase64, 'base64'))
    : nativeImage.createFromPath(resolved.filePath);
  if (image.isEmpty()) {
    return { status: 'invalid_image' };
  }

  await electronClipboardAccess.writeImage(image);
  return { status: 'copied' };
}

export async function exportAttachmentImage(
  attachmentId: string,
  window: BrowserWindow | null,
  nodeId?: string
): Promise<NativeExportAttachmentImageResult> {
  const description = await loadAttachmentResourceDescription(attachmentId);
  if (!description) return { path: null, status: 'not_found' };
  const resolved = await resolveAttachmentFile(description.storageKey);
  if (resolved.status !== 'ready') {
    return { path: null, status: resolved.status };
  }

  const originalName = nodeId ? loadNodeResourceReferences(nodeId)
    .find((reference) => reference.storage_key === description.storageKey && reference.role === 'image')?.original_name : null;
  const defaultFileName = resolveFallbackFileName(description.attachmentId, originalName ?? null, resolved.mimeType);
  const dialogOptions = {
    buttonLabel: 'Save image',
    defaultPath: defaultFileName,
    filters: resolveDialogFilters(defaultFileName, resolved.mimeType),
    title: 'Export image'
  };
  const selection = window
    ? await dialog.showSaveDialog(window, dialogOptions)
    : await dialog.showSaveDialog(dialogOptions);

  if (selection.canceled || !selection.filePath) {
    return { path: null, status: 'cancelled' };
  }

  try {
    await fs.copyFile(resolved.filePath, selection.filePath);
    return { path: selection.filePath, status: 'saved' };
  } catch {
    return { path: null, status: 'save_failed' };
  }
}

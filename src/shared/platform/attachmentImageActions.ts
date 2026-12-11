import { buildAssetMarkdownUrl } from '../../../lib/platform/assetMarkdownUrl';
import { parseCanonicalAttachmentStorageKey } from '../../../lib/platform/attachmentResource';
import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type {
  NativeCopyAttachmentImageResult,
  NativeExportAttachmentImageResult
} from '../../../lib/platform/nativeUtilityContract';

import { resolveRuntimeAttachmentResource } from './attachmentResources';
import { readDemoAttachmentBlob } from './desktop/demoAttachmentBlob';
import { getDemoRuntimeState } from './runtime/demoRuntime';
import { getRuntimeInvoke } from './runtimeInvoke';

function isCopyResult(value: unknown): value is NativeCopyAttachmentImageResult {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    candidate.status === 'copied' ||
    candidate.status === 'not_found' ||
    candidate.status === 'missing_file' ||
    candidate.status === 'invalid_image'
  );
}

function isExportResult(value: unknown): value is NativeExportAttachmentImageResult {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    candidate.status === 'saved' ||
    candidate.status === 'cancelled' ||
    candidate.status === 'not_found' ||
    candidate.status === 'missing_file' ||
    candidate.status === 'save_failed'
  );
}

export async function copyAttachmentImageToClipboard(storageKey: string): Promise<NativeCopyAttachmentImageResult | null> {
  if (getDemoRuntimeState().isDemo) return copyDemoAttachmentImage(storageKey);
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  let pngBase64: string | null = null;
  if (needsPngConversion(storageKey)) {
    try {
      pngBase64 = await readAttachmentAsPngBase64(storageKey);
    } catch {
      return { status: 'invalid_image' };
    }
  }
  // A missing resource goes through without bytes, so the host reports why it cannot be copied.
  const result = await runtimeInvoke(NATIVE_COMMANDS.copyAttachmentImageToClipboard, {
    storage_key: storageKey,
    ...(pngBase64 ? { png_base64: pngBase64 } : {})
  });
  return isCopyResult(result) ? result : null;
}

export async function exportAttachmentImage(storageKey: string, nodeId?: string): Promise<NativeExportAttachmentImageResult | null> {
  if (getDemoRuntimeState().isDemo) return downloadDemoAttachmentImage(storageKey);
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  const result = await runtimeInvoke(NATIVE_COMMANDS.exportAttachmentImage, {
    storage_key: storageKey,
    ...(nodeId ? { node_id: nodeId } : {})
  });
  return isExportResult(result) ? result : null;
}

// The desktop host decodes only PNG and JPEG; the renderer converts the other formats first.
function needsPngConversion(storageKey: string) {
  const mimeType = parseCanonicalAttachmentStorageKey(storageKey)?.mimeType;
  return Boolean(mimeType?.startsWith('image/')) && mimeType !== 'image/png' && mimeType !== 'image/jpeg';
}

async function readAttachmentAsPngBase64(storageKey: string) {
  const resource = await resolveRuntimeAttachmentResource(buildAssetMarkdownUrl(storageKey), { refresh: true });
  if (resource?.status !== 'ready' || !resource.resource_url) return null;
  const response = await fetch(resource.resource_url);
  if (!response.ok) return null;
  const png = await convertImageToPng(await response.blob());
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('PNG read failed'));
    reader.readAsDataURL(png);
  });
}

// The web Demo has no native clipboard or save dialog: it copies through the browser clipboard and saves as a download.
async function copyDemoAttachmentImage(storageKey: string): Promise<NativeCopyAttachmentImageResult> {
  const blob = await readDemoAttachmentBlob(storageKey);
  if (!blob) return { status: 'not_found' };
  try {
    // Browsers accept only PNG images on the clipboard.
    const png = blob.type === 'image/png' ? blob : await convertImageToPng(blob);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    return { status: 'copied' };
  } catch {
    return { status: 'invalid_image' };
  }
}

async function convertImageToPng(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((png) => { if (png) resolve(png); else reject(new Error('PNG conversion failed')); }, 'image/png');
  });
}

async function downloadDemoAttachmentImage(storageKey: string): Promise<NativeExportAttachmentImageResult> {
  const blob = await readDemoAttachmentBlob(storageKey);
  if (!blob) return { status: 'not_found', path: null };
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = storageKey;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  return { status: 'saved', path: storageKey };
}

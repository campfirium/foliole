import { Capacitor, registerPlugin } from '@capacitor/core';

import { getCompanionRuntimeCapability, requireCompanionNativePlugin } from '../../companionRuntimeCapabilities';

interface ImageClipboardHost {
  hasClipboardImage(): Promise<{ available?: boolean }>;
  readClipboardImage(): Promise<{ bytesBase64?: unknown; mimeType?: unknown }>;
}

const nativeClipboard = registerPlugin<ImageClipboardHost>('FolioleCompanionBootstrap');
const EXTENSION: Record<string, string> = {
  'image/avif': 'avif', 'image/bmp': 'bmp', 'image/gif': 'gif', 'image/heic': 'heic',
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'
};

function isNativeClipboard() {
  const runtime = getCompanionRuntimeCapability();
  return runtime.kind !== 'web-preview' && runtime.kind !== 'browser-preview' && Capacitor.isPluginAvailable('FolioleCompanionBootstrap');
}

/** Only asks the system whether an image is present; it never reads the image, so no paste permission prompt is triggered. */
export async function hasClipboardImage(): Promise<boolean> {
  if (!isNativeClipboard()) return false;
  try {
    return (await nativeClipboard.hasClipboardImage())?.available === true;
  } catch {
    return false;
  }
}

/** Read only in response to an explicit paste action. Returns null when the clipboard no longer holds an image; native failures stay visible. */
export async function readClipboardImage(): Promise<File | null> {
  requireCompanionNativePlugin('bootstrap', 'FolioleCompanionBootstrap');
  const result = await nativeClipboard.readClipboardImage();
  if (!result || (result.bytesBase64 !== undefined && typeof result.bytesBase64 !== 'string') ||
      (result.bytesBase64 !== undefined && typeof result.mimeType !== 'string')) {
    throw new Error('Invalid image clipboard response.');
  }
  if (result.bytesBase64 === undefined) return null;
  const raw = atob(result.bytesBase64 as string);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  const mimeType = result.mimeType as string;
  return new File([bytes], `Pasted image.${EXTENSION[mimeType] ?? 'png'}`, { type: mimeType });
}

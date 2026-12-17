export interface RemoteImageResponse {
  status: number;
  location?: string;
  bytesBase64?: string;
}

export interface RemoteImageResourcePlugin {
  readRemoteImageResponse(args: { url: string }): Promise<RemoteImageResponse>;
  writeImageAttachment(args: {
    bytesBase64: string;
    contentHash: string;
    mimeType: string;
    storageKey: string;
  }): Promise<{ storedFile: 'created' | 'reused' }>;
}

export const REMOTE_IMAGE_MAX_BYTES = 32 * 1024 * 1024;
export const REMOTE_IMAGE_MAX_REDIRECTS = 5;

/** One public page as the phone host read it; redirects come back as a status and location to follow. */
export interface RemoteWebPageResponse {
  status: number;
  location?: string;
  contentType?: string;
  bytesBase64?: string;
  /** The body passed REMOTE_WEB_PAGE_MAX_BYTES, so it was not read. */
  tooLarge?: boolean;
}

export interface RemoteWebPagePlugin {
  readRemoteWebPage(args: { url: string }): Promise<RemoteWebPageResponse>;
}

export const REMOTE_WEB_PAGE_MAX_BYTES = 5 * 1024 * 1024;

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
  downloadRemoteFile(args: { url: string }): Promise<RemoteFileDownload>;
  removeDownloadedFile(args: { path: string }): Promise<void>;
  /** One range of a file downloadRemoteFile wrote, at most REMOTE_FILE_READ_MAX_BYTES, as Base64. */
  readDownloadedFile(args: { path: string; offset: number; length: number }): Promise<{ base64: string }>;
}

export const REMOTE_FILE_READ_MAX_BYTES = 4 * 1024 * 1024;

export const REMOTE_WEB_PAGE_MAX_BYTES = 5 * 1024 * 1024;

/** One public file the phone host streamed to a local file; redirects come back as a status and location. */
export interface RemoteFileDownload {
  status: number;
  location?: string;
  contentType?: string;
  /** The local file, read a range at a time with readDownloadedFile and removed with removeDownloadedFile. */
  path?: string;
  byteLength?: number;
  /** The body passed REMOTE_FILE_DOWNLOAD_MAX_BYTES, so nothing was kept. */
  tooLarge?: boolean;
}

export const REMOTE_FILE_DOWNLOAD_MAX_BYTES = 50 * 1024 * 1024;

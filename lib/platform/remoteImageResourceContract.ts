export interface RemoteImageResponse {
  status: number;
  location?: string;
  bytesBase64?: string;
}

export interface RemoteImageResourcePlugin {
  readRemoteImageResponse(args: { referer?: string; url: string }): Promise<RemoteImageResponse>;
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
  /** Reads with GET, or sends `postJson` as a JSON body with POST. */
  readRemoteWebPage(args: { postJson?: string; url: string }): Promise<RemoteWebPageResponse>;
  /** Stops past REMOTE_FILE_DOWNLOAD_PROMPT_BYTES unless `unlimited`, which the user's yes to a large file sets. */
  downloadRemoteFile(args: { url: string; unlimited?: boolean }): Promise<RemoteFileDownload>;
  removeDownloadedFile(args: { path: string }): Promise<void>;
  /** One range of a file downloadRemoteFile wrote, at most REMOTE_FILE_READ_MAX_BYTES, as Base64. */
  readDownloadedFile(args: { path: string; offset: number; length: number }): Promise<{ base64: string }>;
}

export const REMOTE_FILE_READ_MAX_BYTES = 4 * 1024 * 1024;

/** A web page read for its article, on every end; past it the page is not read. */
export const REMOTE_WEB_PAGE_MAX_BYTES = 20 * 1024 * 1024;

/** One public file the phone host streamed to a local file; redirects come back as a status and location. */
export interface RemoteFileDownload {
  status: number;
  location?: string;
  contentType?: string;
  /** The local file, read a range at a time with readDownloadedFile and removed with removeDownloadedFile. */
  path?: string;
  byteLength?: number;
  /** The body passed REMOTE_FILE_DOWNLOAD_PROMPT_BYTES, so nothing was kept. */
  tooLarge?: boolean;
  /** The size the server gave for a body past the threshold, when it gave one. */
  declaredBytes?: number;
}

/**
 * A file a link brings in downloads by itself up to this size, on every end; past it the user, told the size, decides.
 * It is no limit on what can be imported.
 */
export const REMOTE_FILE_DOWNLOAD_PROMPT_BYTES = 100 * 1024 * 1024;

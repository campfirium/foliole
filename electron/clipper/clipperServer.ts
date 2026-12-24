import http from 'node:http';

import { canonicalWebLinkSource } from '../../lib/core/import/webLinkLibraryMatch.js';
import { REMOTE_WEB_PAGE_MAX_BYTES } from '../../lib/platform/remoteImageResourceContract.js';
import { isBearerTokenAuthorized } from '../agentControl/agentControlToken.js';
import { readPublicPageUrl } from '../import/publicPageUrl.js';

import type { ClipOutcome, ClippedPage } from './clipperPageImport.js';

export const CLIPPER_SAVE_PATH = '/clipper/v1/pages';

export interface ClipperServerOptions {
  /** The extension's own origin. A web page cannot send it, so a page can never write to the library. */
  allowedOrigin: string;
  importPage: (page: ClippedPage) => Promise<ClipOutcome>;
  key: string;
}

function sendJson(response: http.ServerResponse, status: number, payload: object) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(`${JSON.stringify(payload)}\n`);
}

/** The request body, or null once it passes the size a downloaded page may have. */
async function readBody(request: http.IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > REMOTE_WEB_PAGE_MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function readPage(body: string): ClippedPage | null {
  try {
    const { html, url } = JSON.parse(body) as Record<string, unknown>;
    if (typeof html !== 'string' || !html.trim() || typeof url !== 'string' || !readPublicPageUrl(url)) return null;
    return { html, url };
  } catch {
    return null;
  }
}

export function createClipperHttpServer(options: ClipperServerOptions) {
  const running = new Map<string, Promise<ClipOutcome>>();

  /** A second click while the page is still being saved waits for the first one. */
  const importOnce = (page: ClippedPage) => {
    const key = canonicalWebLinkSource(page.url);
    const started = running.get(key);
    if (started) return started;
    const task = options.importPage(page).finally(() => running.delete(key));
    running.set(key, task);
    return task;
  };

  const handle = async (request: http.IncomingMessage, response: http.ServerResponse) => {
    if (request.headers.origin !== options.allowedOrigin) return sendJson(response, 403, { error: 'forbidden_origin' });
    if (!isBearerTokenAuthorized(request.headers.authorization, options.key)) return sendJson(response, 401, { error: 'unauthorized' });
    if (request.method !== 'POST' || request.url !== CLIPPER_SAVE_PATH) return sendJson(response, 404, { error: 'not_found' });
    const body = await readBody(request);
    if (body === null) return sendJson(response, 413, { error: 'page_too_large' });
    const page = readPage(body);
    if (!page) return sendJson(response, 400, { error: 'invalid_request' });
    return sendJson(response, 200, await importOnce(page));
  };

  return http.createServer((request, response) => {
    void handle(request, response).catch((error) => {
      console.warn('[clipper] page could not be saved', error);
      sendJson(response, 500, { error: 'internal_error' });
    });
  });
}

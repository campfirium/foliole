import { pathToFileURL } from 'node:url';

import { net, protocol } from 'electron';

import {
  EXT_DOC_IMAGE_PROTOCOL_SCHEME,
  parseExtDocImageRenderUrl
} from '../../lib/platform/extDocImageProtocolUrl.js';
import { svgResponseHeadersFor } from '../../lib/platform/svgResponseHeaders.js';
import { resolveExternalSearchFolder } from '../database/externalSearchFolderOwnership.js';
import { loadExternalSearchFolders } from '../database/externalSearchFolders.js';
import { resolveExternalPreviewImageResource } from '../database/externalSearchPreviewContent.js';

function resolveExternalPreviewFolder(documentAbsolutePath: string) {
  return resolveExternalSearchFolder(
    documentAbsolutePath,
    loadExternalSearchFolders().filter((folder) => folder.access_mode === 'local' && folder.source_executable)
  );
}

function buildMissingResponse(status: number) {
  return new Response(null, {
    headers: { 'cache-control': 'no-store' },
    status
  });
}

export function registerExtDocImageProtocol() {
  protocol.handle(EXT_DOC_IMAGE_PROTOCOL_SCHEME, async (request) => {
    const parts = parseExtDocImageRenderUrl(request.url);
    if (!parts) {
      return buildMissingResponse(400);
    }

    const resource = resolveExternalPreviewImageResource(
      parts.imageDestination,
      parts.documentAbsolutePath,
      resolveExternalPreviewFolder(parts.documentAbsolutePath)
    );
    if (!resource) {
      return buildMissingResponse(404);
    }

    const response = await net.fetch(pathToFileURL(resource.filePath).toString());
    return new Response(response.body, {
      headers: {
        'cache-control': 'no-store',
        'content-type': resource.mimeType,
        ...svgResponseHeadersFor(resource.mimeType)
      },
      status: response.status >= 200 && response.status <= 599 ? response.status : 200
    });
  });
}

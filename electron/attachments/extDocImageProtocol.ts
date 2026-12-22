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
import { getLocalFileMetadata } from '../database/localFiles.js';
import { isSameOrNestedPath } from '../libraryPathSafety.js';

function loadLocalExternalFolders() {
  return loadExternalSearchFolders().filter((folder) => folder.access_mode === 'local' && folder.source_executable);
}

// Imported article text can carry this link with any document path. Merely looking up a network path makes Windows
// sign in to that server, so a network document must be one the user opened or keeps in a registered folder.
function isUnknownNetworkDocument(documentAbsolutePath: string) {
  if (!/^[\\/]{2}/u.test(documentAbsolutePath)) return false;
  const isRegistered = loadLocalExternalFolders()
    .some((folder) => folder.folder_path.trim() && isSameOrNestedPath(documentAbsolutePath, folder.folder_path));
  return !isRegistered && !getLocalFileMetadata(documentAbsolutePath);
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
    if (isUnknownNetworkDocument(parts.documentAbsolutePath)) {
      return buildMissingResponse(404);
    }

    const resource = resolveExternalPreviewImageResource(
      parts.imageDestination,
      parts.documentAbsolutePath,
      resolveExternalSearchFolder(parts.documentAbsolutePath, loadLocalExternalFolders())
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

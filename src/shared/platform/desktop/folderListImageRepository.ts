import { resolveFolderListImages } from '../../../../lib/core/nodes/folderListImage';
import { FOLDER_LIST_IMAGES_MAX_NODES, type FolderListImages } from '../../../../lib/platform/folderListViewContract';
import type { FolderListViewLook } from '../../../../lib/platform/folderListViewLook';
import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import { createBoundedCache } from '../../lib/boundedCache';
import { resolveRuntimeAttachmentResource } from '../attachmentResources';
import { resolveRemoteImageRenderSource } from '../external/remoteImageRenderSource';
import { getRuntimeInvoke } from '../runtimeInvoke';

type LocalNode = { content: string; frontmatter?: string | null; kind: string; parentNodeId: string | null };
type ImageSource = FolderListViewLook['imageSource'];
type Waiter = (image: Promise<string | null>) => void;

/** Keeps the last shown images so returning to a folder paints them at once; every visit still reads them again. */
const shownImages = createBoundedCache<string, string | null>(1000);

async function readImages(
  nodeIds: string[], nodesById: Record<string, LocalNode>, source: ImageSource
): Promise<FolderListImages> {
  const invoke = getRuntimeInvoke();
  if (invoke) return invoke(NATIVE_COMMANDS.loadFolderListImages, { nodeIds, source });
  // The web demo has no database and keeps whole bodies in memory.
  return resolveFolderListImages(nodeIds, {
    ...(source === 'property' ? { readProperty: (nodeId: string) => nodesById[nodeId]?.frontmatter ?? '' } : {}),
    readBody: (nodeId) => nodesById[nodeId]?.content ?? '',
    readNode: (nodeId) => {
      const node = nodesById[nodeId];
      return node ? { kind: node.kind, parentId: node.parentNodeId } : null;
    }
  });
}

async function toDisplaySource(image: string | null | undefined) {
  if (!image) return null;
  if (!image.startsWith('asset://')) {
    // The desktop window only loads web images through its own protocol; the web demo has no such protocol.
    return getRuntimeInvoke() ? resolveRemoteImageRenderSource({ nodeId: null, persist: false, sourceUrl: image }) : image;
  }
  const resolution = await resolveRuntimeAttachmentResource(image, { refresh: true });
  return resolution?.status === 'ready' ? resolution.resource_url || null : null;
}

/** One loader per open folder. Rows that appear together share one request, and each row is read once per visit. */
export function createFolderListImageLoader(args: {
  getNodesById: () => Record<string, LocalNode>;
  libraryScope: string | undefined;
  source: ImageSource;
}) {
  const requested = new Map<string, Promise<string | null>>();
  let waiting = new Map<string, Waiter>();
  const cacheKey = (nodeId: string) => `${args.libraryScope ?? ''}\u0000${args.source}\u0000${nodeId}`;

  const flush = () => {
    const batch = [...waiting];
    waiting = new Map();
    for (let start = 0; start < batch.length; start += FOLDER_LIST_IMAGES_MAX_NODES) {
      const part = batch.slice(start, start + FOLDER_LIST_IMAGES_MAX_NODES);
      const images = readImages(part.map(([nodeId]) => nodeId), args.getNodesById(), args.source);
      for (const [nodeId, resolve] of part) resolve(images.then((result) => toDisplaySource(result[nodeId])));
    }
  };

  return {
    /** Undefined until this node has been read in this or an earlier visit. */
    peek: (nodeId: string) => shownImages.get(cacheKey(nodeId)),
    load(nodeId: string) {
      const known = requested.get(nodeId);
      if (known) return known;
      const request = new Promise<string | null>((resolve) => {
        if (waiting.size === 0) queueMicrotask(flush);
        waiting.set(nodeId, resolve);
      }).then((source) => {
        shownImages.set(cacheKey(nodeId), source);
        return source;
      });
      requested.set(nodeId, request);
      request.catch(() => requested.delete(nodeId));
      return request;
    },
    /** A broken or icon-sized image counts as no image. */
    reject(nodeId: string) {
      shownImages.set(cacheKey(nodeId), null);
      requested.set(nodeId, Promise.resolve(null));
    }
  };
}

export type FolderListImageLoader = ReturnType<typeof createFolderListImageLoader>;

export function resetFolderListImagesForTests() {
  shownImages.clear();
}

import { parseAssetMarkdownUrl } from '../../platform/assetMarkdownUrl.js';
import { collectMarkdownImageReferences, parseMarkdownImageTarget } from '../import/markdownImageReferences.js';
import { readLeadingFrontmatterLines } from '../markdown/leadingFrontmatter.js';

export interface FolderListImageNode {
  kind: string;
  parentId: string | null;
}

export interface FolderListImageReader {
  readBody: (nodeId: string) => string;
  /** Present when the image comes from the `image_url` property instead of the body. */
  readProperty?: (nodeId: string) => string;
  /** Returns null for a missing or deleted node. */
  readNode: (nodeId: string) => FolderListImageNode | null;
}

const FIRST_SCAN_LENGTH = 20_000;

function findUsableImage(body: string) {
  for (const reference of collectMarkdownImageReferences(body)) {
    const destination = parseMarkdownImageTarget(reference.rawTarget)?.destination;
    if (destination && (/^https?:\/\//iu.test(destination) || parseAssetMarkdownUrl(destination))) return destination;
  }
  return null;
}

/** The first image a list can show: a stored attachment or a web image, never an inline or unresolved one. */
export function findFirstListImage(body: string) {
  const start = body.indexOf('![');
  if (start < 0) return null;
  const rest = body.slice(start);
  const early = findUsableImage(rest.slice(0, FIRST_SCAN_LENGTH));
  return early ?? (rest.length > FIRST_SCAN_LENGTH ? findUsableImage(rest) : null);
}

/** The web image an importer stored in the `image_url` property. */
export function findPropertyImage(frontmatter: string) {
  for (const line of readLeadingFrontmatterLines(frontmatter)) {
    const value = /^image_url\s*:\s*(.+)$/iu.exec(line)?.[1]?.trim().replace(/^(['"])(.*)\1$/u, '$2');
    if (value && /^https?:\/\//iu.test(value)) return value;
  }
  return null;
}

function isReadingMaterial(node: FolderListImageNode | null): node is FolderListImageNode {
  return node?.kind === 'topic' || node?.kind === 'item';
}

/** Climbs from a chapter, excerpt or Item to the whole book or article it belongs to. */
function resolveWholeWorkId(nodeId: string, readNode: FolderListImageReader['readNode']) {
  const visited = new Set([nodeId]);
  let currentId = nodeId;
  for (;;) {
    const parentId = readNode(currentId)?.parentId;
    if (!parentId || visited.has(parentId) || !isReadingMaterial(readNode(parentId))) return currentId;
    visited.add(parentId);
    currentId = parentId;
  }
}

/**
 * Picks the image of the whole work first, because importers put a book cover in the body of the book's own topic and
 * chapter images are illustrations. A node's own image is used only when the whole work has none.
 */
export function resolveFolderListImages(nodeIds: readonly string[], reader: FolderListImageReader) {
  const imageById = new Map<string, string | null>();
  const readImage = (nodeId: string) => {
    const known = imageById.get(nodeId);
    if (known !== undefined) return known;
    const image = reader.readProperty
      ? findPropertyImage(reader.readProperty(nodeId))
      : findFirstListImage(reader.readBody(nodeId));
    imageById.set(nodeId, image);
    return image;
  };
  return Object.fromEntries(nodeIds.map((nodeId) => [
    nodeId, readImage(resolveWholeWorkId(nodeId, reader.readNode)) ?? readImage(nodeId)
  ]));
}

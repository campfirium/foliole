import { createHash } from 'node:crypto';

import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { writeNodeBody } from '../../lib/core/database/nodeBodyMutation.js';
import { upsertNodeSnapshot } from '../../lib/core/database/nodeMutations.js';
import { ensureNodesParentMembership } from '../../lib/core/database/nodeOrderMutations.js';
import type { NodeResourceReference } from '../../lib/core/database/nodeResourceReferences.js';
import { readBodyPartIds } from '../../lib/core/database/partitionedNodeBody.js';
import { partitionStoredNodeBody } from '../../lib/core/database/partitionedNodeBodyMutation.js';
import { epubBookLinkRewriters, type EpubBookLinkRewriter } from '../../lib/core/import/epub/epubBookLinkRewrite.js';
import { prepareEpubBookNode, buildEpubRootContent, localizeEpubDataImages, type PreparedBookNode } from '../../lib/core/import/epub/epubPreparedBook.js';
import { type EpubSplitDepth } from '../../lib/core/import/epub/epubSplitDepth.js';
import { describeEpubSplitOutlines, splitRawEpubBook } from '../../lib/core/import/epub/epubSplitOutline.js';
import { createEpubGeneratedNodeId } from '../../lib/core/import/epubGeneratedNodeIdentity.js';
import { createPreparedDesktopTextImport } from '../../lib/core/import/fingerprint.js';
import { TEXT_BODY_MAX_BYTES, utf8ByteLength } from '../../lib/core/nodes/textBodyBudget.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { runPreparedImport } from '../database/importPipeline.js';
import { linkDataImageResources, persistDataImageFiles } from '../database/importPipelineDataImages.js';

import { readRawEpubBook } from './epubImportBook.js';
import { importEmbeddedImagesForNode } from './epubImportImages.js';
import { persistImportedOpeningTexts } from './epubImportOpeningText.js';
import { appendReason, applyAggregateDegrade } from './epubImportResult.js';
import { ensureTrackedImportTarget } from './epubImportTracking.js';
import { type RawBookNode } from './epubImportTree.js';
import { mapInTurns } from './epubImportTurns.js';
import { applyEpubSequentialReadingMode } from './epubSequentialReading.js';
import { createFileBackedEpubImage, epubImageFilePath, stageEpubText } from './epubStagedContent.js';
import { type ImportSourceDescriptor } from './importSourcePipeline.js';

interface EpubImportOptions {
  sequentialReadingMode?: 'free' | 'sequential';
  sourceIdentity?: string;
  splitDepth?: EpubSplitDepth;
  sourceTrackingMode?: 'tracked' | 'untracked';
  targetNodeId?: string;
}

type ImportBookNode = PreparedBookNode & { dataImageResources?: NodeResourceReference[] };

function prepareBookNode(node: RawBookNode, index: number, importedAt: string, root?: string) {
  const prepared = prepareEpubBookNode(node, index, importedAt);
  return root ? stageEpubText(prepared, ['content'], root) : prepared;
}

/** Writes a body's inline images at once, so one chapter's bytes are held at a time. */
function stageDataImages<T extends { content: string; degradedReason: string | null }>(source: T) {
  const { node, images, resources } = localizeEpubDataImages(source);
  persistDataImageFiles(images);
  return { ...node, dataImageResources: resources };
}

function prepareImportNode(node: RawBookNode, index: number, importedAt: string, root?: string): ImportBookNode {
  const prepared = stageDataImages(prepareEpubBookNode(node, index, importedAt));
  return root ? stageEpubText(prepared, ['content'], root) : prepared;
}

const renameSplitImage: Parameters<typeof splitRawEpubBook>[2] = (image, destination) => {
  const filePath = epubImageFilePath(image);
  const metadata = { destination, mimeType: image.mimeType, originalName: image.originalName };
  return filePath ? createFileBackedEpubImage(metadata, filePath) : { ...metadata, bytes: image.bytes };
};

function createBookNodes(
  driver: DatabaseDriver,
  parentNodeId: string,
  sourceFingerprint: string,
  importedAt: string,
  nodes: ImportBookNode[],
  linkRewriterFor: (idForKey: (key: string) => string) => EpubBookLinkRewriter
) {
  const nodeIdsByKey = new Map(nodes.map((node) => [node.key, createEpubGeneratedNodeId(
    createHash('sha256').update(`${sourceFingerprint}\u001f${node.key}`).digest('hex')
  )]));
  const rewriteLinks = linkRewriterFor((key) => nodeIdsByKey.get(key)!);
  const unplacedNodeIds: string[] = [];
  for (const node of nodes) {
    const nodeId = nodeIdsByKey.get(node.key)!;
    const linked = rewriteLinks(node.content, node.key);
    // Staged bodies write through, so the image pass below reads the linked text too.
    if (linked !== node.content) node.content = linked;
    const content = node.content;
    const needsPartition = utf8ByteLength(content) > TEXT_BODY_MAX_BYTES;
    upsertNodeSnapshot(driver, {
      anchorLink: null,
      content: needsPartition ? '' : content,
      createdAt: importedAt,
      hideTitleHeading: node.hideTitleHeading,
      isTitleManual: true,
      kind: 'topic',
      nodeId,
      parentNodeId: node.parentKey ? (nodeIdsByKey.get(node.parentKey) ?? parentNodeId) : parentNodeId,
      position: null,
      reveal: null,
      title: node.title,
      updatedAt: importedAt
    }, { onParentMembershipNeeded: (id) => unplacedNodeIds.push(id) });
    linkDataImageResources(driver, nodeId, node.dataImageResources ?? []);
    if (needsPartition) {
      writeNodeBody({ driver, nodeId, content, title: node.title, updatedAt: importedAt });
    }
    partitionStoredNodeBody(driver, nodeId, importedAt, { retireEmptyParts: true });
  }
  // Placing chapters one by one would rewrite the whole book's order for every chapter.
  ensureNodesParentMembership(driver, unplacedNodeIds);
  return nodeIdsByKey;
}

async function finalizeBookNodes(
  nodes: PreparedBookNode[],
  nodeIdsByKey: Map<string, string>,
  importedAt: string,
  root?: string
) {
  const finalizedNodes: PreparedBookNode[] = [];
  for (const node of nodes) {
    const nodeId = nodeIdsByKey.get(node.key);
    if (!nodeId) {
      finalizedNodes.push(node);
      continue;
    }
    const finalized = await importEmbeddedImagesForNode(nodeId, importedAt, node);
    finalizedNodes.push(root ? stageEpubText(finalized, ['content'], root) : finalized);
  }
  return finalizedNodes;
}

export async function loadEpubPreview(source: ImportSourceDescriptor) {
  const book = await readRawEpubBook(source);
  try {
    const importedAt = new Date().toISOString();
    const nodes = await mapInTurns(book.nodes, (node, index) => prepareBookNode(node, index, importedAt, book.workingDirectory));
    const content = [buildEpubRootContent(book.title, book.rootContent), ...nodes.map((node) => node.content)].join('\n\n').trim();
    const outlines = describeEpubSplitOutlines(book, renameSplitImage);
    return { content, ...(outlines ? { outlines } : {}) };
  } finally { await book.dispose?.(); }
}

function prepareRootImport(
  source: ImportSourceDescriptor,
  importedAt: string,
  root: { content: string; degradedReason: string | null; embeddedImages: Array<{ destination: string }> },
  options?: EpubImportOptions
) {
  return stageDataImages(createPreparedDesktopTextImport({
    content: root.content,
    degradedReason: root.degradedReason,
    fileName: source.sourceName,
    filePath: source.filePath,
    importedAt,
    kind: 'epub',
    managedEpubImageDestinations: root.embeddedImages.map((image) => image.destination),
    ...(options?.sourceIdentity === undefined ? {} : { sourceIdentity: options.sourceIdentity }),
    sourceTrackingMode: options?.sourceTrackingMode ?? 'untracked',
    sourceProfile: 'epub',
    titleStrategy: 'heading'
  }));
}

export async function runEpubImport(source: ImportSourceDescriptor, importedAt: string, options?: EpubImportOptions) {
  const book = await readRawEpubBook(source);
  try {
    const split = options?.splitDepth === undefined ? null : splitRawEpubBook(book, options.splitDepth, renameSplitImage);
    const { root, nodes: placed } = split ?? { nodes: book.nodes, root: {
      content: book.rootContent, degradedReason: book.rootDegradedReason, embeddedImages: book.rootEmbeddedImages
    } };
    const nodes = await mapInTurns(placed, (node, index) => prepareImportNode(node, index, importedAt, book.workingDirectory));
    const links = epubBookLinkRewriters(book, placed);
    const rootNode = prepareRootImport(source, importedAt, {
      ...root, content: buildEpubRootContent(book.title, links.forBookTopic(root.content, null))
    }, options);
    const { imported, nodeId, nodeIdsByKey } = await runWithDatabaseConnectionOwner(() => {
      const { driver, sqlite } = openDatabaseConnection();
      return sqlite.transaction(() => {
        if (options?.targetNodeId) ensureTrackedImportTarget(rootNode, options.targetNodeId);
        const imported = runPreparedImport(rootNode);
        const nodeId = imported.nodeId;
        if (!nodeId) throw new Error('EPUB import failed: parent node was not created');
        linkDataImageResources(driver, nodeId, rootNode.dataImageResources);
        return { imported, nodeId, nodeIdsByKey: createBookNodes(
          driver, nodeId, imported.sourceFingerprint, importedAt, nodes, links.forChapters) };
      }).immediate();
    });
    const finalizedRoot = await importEmbeddedImagesForNode(nodeId, importedAt, {
      content: rootNode.content, degradedReason: rootNode.degradedReason,
      embeddedImages: root.embeddedImages, title: rootNode.nodeTitle
    });
    const finalizedNodes = await finalizeBookNodes(
      nodes, nodeIdsByKey, importedAt, book.workingDirectory);
    return await runWithDatabaseConnectionOwner(() => {
      if (options?.sequentialReadingMode) {
        const { driver } = openDatabaseConnection();
        const readingNodeIds = [...nodeIdsByKey.values()].flatMap(id => {
          const parts = readBodyPartIds(driver, id);
          return parts.length ? parts : [id];
        });
        applyEpubSequentialReadingMode({
          driver, importedAt, mode: options.sequentialReadingMode, nodeIds: readingNodeIds, sourceNodeId: nodeId
        });
      }
      persistImportedOpeningTexts({ finalizedNodes, finalizedRoot, nodeIdsByKey,
        rootNodeId: nodeId, rootTitle: rootNode.nodeTitle });
      const aggregateReason = finalizedNodes.reduce<string | null>(
        (reason, node) => appendReason(reason, node.degradedReason),
        appendReason(imported.degradedReason, finalizedRoot.degradedReason)
      );
      return applyAggregateDegrade(imported, aggregateReason);
    });
  } finally { await book.dispose?.(); }
}

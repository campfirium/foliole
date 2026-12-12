import { bodyPartNodeId } from '../database/bodyPartitionIdentity.js';
import { TEXT_BODY_MAX_BYTES, utf8ByteLength } from '../nodes/textBodyBudget.js';

import { splitImportBody } from './importBodySegments.js';
import { collectDataImageSourceSpans } from './importDataImageNodes.js';
import { collectMarkdownImageReferences } from './markdownImageReferences.js';

export interface ImportBodyPart {
  content: string;
  id: string;
  title: string;
}

/**
 * Splits an imported body that is over the single-topic budget the same way the computers do after an import:
 * the parent keeps an empty body and each part becomes a numbered sub-topic with a stable identity.
 * An empty list means the body fits and stays on the topic itself.
 */
export function planImportBodyParts(node: { content: string; id: string; title: string }): ImportBodyPart[] {
  if (utf8ByteLength(node.content) <= TEXT_BODY_MAX_BYTES) return [];
  const imageSpans = [
    ...(node.content.includes('![')
      ? collectMarkdownImageReferences(node.content).map(({ start, end }) => ({ from: start, to: end })) : []),
    ...collectDataImageSourceSpans(node.content)
  ];
  return splitImportBody(node.content, TEXT_BODY_MAX_BYTES, imageSpans).map((part, index) => ({
    content: part.content, id: bodyPartNodeId(node.id, index), title: `${node.title} (${index + 1})`
  }));
}

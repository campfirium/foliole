import type { NodeResourceReference } from '../../../../../lib/core/database/nodeResourceReferences';
import { recoverArticleImage } from '../../../../../lib/core/import/articleImageRecovery';
import { localizeArticleImageSource, replaceArticleImageSource } from '../../../../../lib/core/import/replaceArticleImageSource';
import { parseCanonicalAttachmentStorageKey } from '../../../../../lib/platform/attachmentResource';
import { FolioleCompanionSync } from '../../companionWorkspaceRuntimeRepository';

import { commitCompanionImageArticle, readCompanionArticleSourcePage, readCompanionImageArticle } from './companionArticleImageStore';
import { importCompanionImageResource } from './companionImageImporter';

export async function recoverCompanionArticleImage(nodeId: string, storageKey: string, expectedContent: string) {
  let resource: NodeResourceReference | undefined;
  const pageUrl = await readCompanionArticleSourcePage(nodeId);
  return recoverArticleImage({
    storageKey,
    replaceSource: replaceArticleImageSource,
    port: {
      read: async () => {
        const article = await readCompanionImageArticle(nodeId);
        return article?.content === expectedContent ? article : null;
      },
      // Recovery only re-links a reference whose file is gone. A stored file with bad bytes cannot be
      // fixed here (the image writer refuses to replace it), so hashing it would only cost a full read.
      exists: async (key) => {
        const identity = parseCanonicalAttachmentStorageKey(key);
        if (!identity) return false;
        return (await FolioleCompanionSync.resolveAttachmentResource({
          attachment_id: identity.contentHash, content_hash: identity.contentHash,
          mime_type: identity.mimeType, presence_only: true, storage_key: key
        })).status === 'ready';
      },
      importImage: async (url) => {
        const image = await importCompanionImageResource(url, pageUrl);
        resource = { storage_key: image.storageKey, original_name: image.originalName, role: 'image' };
        return image.storageKey;
      },
      commit: (before, after) => commitCompanionImageArticle(nodeId, before, after, resource)
    }
  });
}

export async function importCompanionArticleImage(nodeId: string, sourceUrl: string) {
  const before = await readCompanionImageArticle(nodeId);
  if (!before) return null;
  const image = await importCompanionImageResource(sourceUrl, await readCompanionArticleSourcePage(nodeId));
  const localizedContent = localizeArticleImageSource(before.content, sourceUrl, image.storageKey);
  const saved = localizedContent === before.content || await commitCompanionImageArticle(nodeId, before, {
    content: localizedContent,
    imageSources: { ...before.imageSources, [image.storageKey]: sourceUrl }
  }, { storage_key: image.storageKey, original_name: image.originalName, role: 'image' });
  if (!saved) return null;
  return {
    status: 'imported' as const, attachment_id: image.contentHash, attachment_record: 'created' as const,
    created_at: new Date().toISOString(), hash: image.contentHash, mime_type: image.mimeType,
    original_name: image.originalName, size_bytes: image.sizeBytes, storage_key: image.storageKey,
    stored_file: image.storedFile
  };
}

import { sliceAideMaterialText } from '../../lib/core/assistant/aideMaterialText.js';
import { getFeedItem } from '../../lib/core/feed/feedStore.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { readExternalDocumentText } from '../database/externalDocumentText.js';
import { openFeedDatabase } from '../feed/feedRuntime.js';

import type { AideLocalToolHandler } from './aideLocalReadTools.js';

// External documents are files and imported sources outside the library's topics that Foliole indexes for search.
export const AIDE_LOCAL_EXTERNAL_TOOLS: Record<string, AideLocalToolHandler> = {
  read_external_document: async (args) => {
    const document = await readExternalDocumentText(String(args.path));
    if (!document) return { ok: false, payload: { error: 'not_found', message: 'No External document has that path.' } };
    const { content, ...described } = document;
    const segment = sliceAideMaterialText(content, typeof args.offset === 'number' ? args.offset : 0,
      typeof args.length === 'number' ? args.length : undefined);
    return { ok: true, payload: { document: { ...described, ...segment } } };
  },
  // Feed posts are text from outside websites: the payload says so, and the tool description tells the model to treat it as data.
  read_feed_post: async (args) => {
    const post = await runWithDatabaseConnectionOwner(() => getFeedItem(openFeedDatabase(), String(args.id)));
    if (!post) return { ok: false, payload: { error: 'not_found', message: 'No Feed post has that id.' } };
    const segment = sliceAideMaterialText(post.content, typeof args.offset === 'number' ? args.offset : 0,
      typeof args.length === 'number' ? args.length : undefined);
    return { ok: true, payload: { post: {
      author: post.author, content_kind: post.contentKind, id: post.id, published_at: post.publishedAt,
      saved_topic_id: post.libraryState === 'saved' ? post.topicNodeId : null, site_name: post.siteName,
      title: post.title, untrusted_content: true, url: post.url, ...segment
    } } };
  }
};

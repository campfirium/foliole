import { stringify } from 'yaml';

import { demoteBodyTitleHeadings } from '../readwise/readwiseApiDocumentContent.js';

import type { FeedItem } from './feedStore.js';

/**
 * The same header keys a Readwise article import writes, so a saved post and an imported
 * article with the same `source_url` recognize each other.
 */
export function formatFeedTopicContent(item: Pick<FeedItem, 'author' | 'content' | 'imageUrl' | 'publishedAt'
  | 'siteName' | 'summary' | 'title' | 'url'> & { contentKind?: FeedItem['contentKind']; siteUrl?: string | null; tags?: string[] }) {
  const metadata = Object.fromEntries(Object.entries({
    author: item.author,
    category: 'rss',
    content_kind: item.contentKind,
    full_title: item.title,
    image_url: item.imageUrl,
    published_at: item.publishedAt,
    site_name: item.siteName,
    site_url: item.siteUrl,
    source_url: item.url,
    summary: item.summary,
    tags: item.tags,
    url: item.url
  }).filter(([, value]) => value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0)));
  const frontmatter = stringify(metadata, { lineWidth: 0 }).trimEnd();
  const body = demoteBodyTitleHeadings(item.content.trim());
  return [`---\n${frontmatter}\n---`, `# ${item.title}`, body].filter(Boolean).join('\n\n');
}

import type { NativeWebLinkFallback } from '../../lib/platform/nativeContract.js';
import { readWebLinkSource } from '../import/webLinkContent.js';
import { webPageArticlePayload } from '../import/webPageRead.js';

import { sentPageDeps, type ClippedPage } from './clipperPageImport.js';

export type CopyOutcome =
  /** `rule_missed` comes with text too: the page was read the default way. */
  | { status: 'copied' | 'rule_missed'; text: string }
  | { status: NativeWebLinkFallback['reason'] };

/**
 * The Markdown a saved article of this page would have, for the extension to put on the clipboard. Nothing is stored
 * and no image is downloaded, so a page the library already holds is read the same way. A video gives its transcript
 * without the description and figures around it.
 */
export async function copyClippedPage(page: Pick<ClippedPage, 'html' | 'url'>): Promise<CopyOutcome> {
  const source = await readWebLinkSource(page.url, { ...sentPageDeps(page), transcriptOnly: true });
  if (source.kind === 'failed') return { status: source.outcome.fallback.reason };
  // A paper without a web version is a PDF, which has no text to give here.
  if (source.kind === 'paper-pdf') return { status: 'no_article' };
  if (source.article.transcriptMissing) return { status: 'no_transcript' };
  const { content } = await webPageArticlePayload(source.article);
  return { status: source.article.ruleMissed ? 'rule_missed' : 'copied', text: content };
}

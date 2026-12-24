import { parseArxivLink } from '../../lib/core/import/arxivLink.js';
import { keepClippedWebPage } from '../import/clippedWebPages.js';

import { toWebPage, type ClippedPage } from './clipperPageImport.js';

/**
 * The user asked, in the browser, to have this page's capture fixed. Only then is the page kept for an agent to
 * look at. An arXiv paper is read from its web version, so what the browser shows does not help there.
 */
export function repairClippedPage(
  page: Pick<ClippedPage, 'html' | 'url'>,
  deps: { openMainWindow: () => Promise<unknown>; requestRepair: (url: string) => void }
) {
  if (!parseArxivLink(page.url)) keepClippedWebPage(page.url, toWebPage(page));
  deps.requestRepair(page.url);
  void deps.openMainWindow().catch((error) => console.warn('[clipper] the window could not be opened', error));
}

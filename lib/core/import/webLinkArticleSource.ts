import { ar5ivHtmlUrl, arxivHtmlUrl, parseArxivLink, type ArxivPaper } from './arxivLink.js';
import { parseYoutubeVideoId } from './youtubeLink.js';

/** What one page read gave; every outcome short of an article carries why, for a link that is not a paper. */
export type WebLinkPageRead<A, O> =
  | { kind: 'article'; article: A }
  /** The page is not there (404), or holds no article. */
  | { kind: 'missing'; outcome: O }
  /** The page is past the size limit. */
  | { kind: 'too-large'; outcome: O }
  /** Refused, unreachable, or not a web page. */
  | { kind: 'failed'; outcome: O };

export type WebLinkArticleSource<A, O> =
  | { kind: 'article'; article: A }
  /** An arXiv paper with no usable web version, which comes in as its PDF. */
  | { kind: 'paper-pdf'; paper: ArxivPaper }
  | { kind: 'failed'; outcome: O };

/** Reads one page; `paperOnly` keeps only a LaTeXML paper body. */
export type WebLinkPageReader<A, O> = (pageUrl: string, paperOnly: boolean) => Promise<WebLinkPageRead<A, O>>;

/**
 * Where a linked page's article comes from, shared by desktop and phone. An arXiv link reads arXiv's own web version;
 * when that is missing, ar5iv's conversion of the latest version, but never for a link naming one version, since
 * ar5iv keeps a single version per paper. A paper with neither, or a web version past the size limit, comes in as
 * its PDF. A refused or unreachable arXiv answers why instead. A YouTube video is read by `readVideo`, whose article
 * is its transcript.
 */
export async function readWebLinkArticle<A, O>(url: string, read: WebLinkPageReader<A, O>,
  readVideo: (videoId: string) => Promise<WebLinkPageRead<A, O>>): Promise<WebLinkArticleSource<A, O>> {
  const videoId = parseYoutubeVideoId(url);
  const paper = parseArxivLink(url);
  if (!paper) {
    const page = await (videoId ? readVideo(videoId) : read(url, false));
    return page.kind === 'article' ? page : { kind: 'failed', outcome: page.outcome };
  }
  const official = await read(arxivHtmlUrl(paper), true);
  if (official.kind === 'article' || official.kind === 'failed') return official;
  if (official.kind === 'missing' && !paper.version) {
    const ar5iv = await read(ar5ivHtmlUrl(paper), true);
    if (ar5iv.kind === 'article') return ar5iv;
  }
  return { kind: 'paper-pdf', paper };
}

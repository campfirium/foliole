/** arXiv itself, and ar5iv's conversions of its papers, which name papers the same way. */
const ARXIV_HOSTS = new Set(['arxiv.org', 'www.arxiv.org', 'export.arxiv.org', 'ar5iv.labs.arxiv.org', 'ar5iv.org', 'www.ar5iv.org']);
/** `2312.00752` since 2007, `hep-th/9901001` or `math.GT/0309136` before. */
const ARXIV_ID = String.raw`(\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(v\d+)?`;
const ARXIV_PATH = new RegExp(String.raw`^\/(abs|pdf|html)\/${ARXIV_ID}(?:\.pdf)?(?:\/.*)?$`);

export interface ArxivPaper {
  /** Paper identifier without version, such as `2312.00752`. */
  id: string;
  /** `v2` when the link names one version, otherwise null for the latest. */
  version: string | null;
}

/** Reads the paper behind an arXiv abstract, PDF or HTML link; null for any other link. */
export function parseArxivLink(url: string): ArxivPaper | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!ARXIV_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  const match = ARXIV_PATH.exec(parsed.pathname);
  if (!match) return null;
  return { id: match[2]!, version: match[3] ?? null };
}

function paperPath(paper: ArxivPaper) {
  return `${paper.id}${paper.version ?? ''}`;
}

/** The paper's LaTeXML web version, which carries formulas as MathML with TeX. */
export function arxivHtmlUrl(paper: ArxivPaper) {
  return `https://arxiv.org/html/${paperPath(paper)}`;
}

/**
 * The same LaTeXML conversion from arXivLabs' ar5iv, which also covers many papers arXiv itself has no web version
 * for. A paper it could not convert redirects to its abstract page, which holds no paper body.
 */
export function ar5ivHtmlUrl(paper: ArxivPaper) {
  return `https://ar5iv.labs.arxiv.org/html/${paperPath(paper)}`;
}

export function arxivPdfUrl(paper: ArxivPaper) {
  return `https://arxiv.org/pdf/${paperPath(paper)}`;
}

export function arxivAbsUrl(paper: ArxivPaper) {
  return `https://arxiv.org/abs/${paperPath(paper)}`;
}

function decodeEntities(value: string) {
  return value
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&(quot|apos|lt|gt|amp);/g, (_, name: string) => ({ amp: '&', apos: "'", gt: '>', lt: '<', quot: '"' })[name]!);
}

/** The paper's title from its abstract page's citation metadata, which every arXiv paper has. */
export function readArxivCitationTitle(html: string) {
  const match = /<meta\s+name=["']citation_title["']\s+content=["']([^"']+)["']/i.exec(html);
  return match ? decodeEntities(match[1]!).replace(/\s+/g, ' ').trim() || null : null;
}

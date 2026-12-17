const ARXIV_HOSTS = new Set(['arxiv.org', 'www.arxiv.org', 'export.arxiv.org']);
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

export function arxivPdfUrl(paper: ArxivPaper) {
  return `https://arxiv.org/pdf/${paperPath(paper)}`;
}

export function arxivAbsUrl(paper: ArxivPaper) {
  return `https://arxiv.org/abs/${paperPath(paper)}`;
}

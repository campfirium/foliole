import type { ArticleBody } from '../../platform/articleTarget.js';
import { countLeadingFrontmatterLines } from '../markdown/leadingFrontmatter.js';

const LEVEL_ONE_HEADING = /^\s{0,3}#\s+\S/u;

export function renderArticleMarkdownText(article: ArticleBody) {
  const title = article.title.trim() || 'Untitled';
  const lines = article.markdown.replace(/\r\n?/gu, '\n').split('\n');
  const bodyStart = countLeadingFrontmatterLines(lines);
  const firstContent = lines.findIndex((line, index) => index >= bodyStart && line.trim().length > 0);
  if (firstContent >= 0 && LEVEL_ONE_HEADING.test(lines[firstContent] ?? '')) {
    return `${lines.join('\n').trimEnd()}\n`;
  }
  const frontmatter = lines.slice(0, bodyStart).join('\n');
  const body = lines.slice(bodyStart).join('\n').trim();
  return [frontmatter, `# ${title}`, body].filter(Boolean).join('\n\n') + '\n';
}

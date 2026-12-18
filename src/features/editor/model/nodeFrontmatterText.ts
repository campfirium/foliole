import { joinLeadingFrontmatter, splitLeadingFrontmatter } from '../../../../lib/core/markdown/leadingFrontmatter';

/** The properties area shows the YAML between the delimiter lines; the stored field keeps both of them. */
export function readNodeFrontmatterText(field: string) {
  return splitLeadingFrontmatter(field)?.frontmatter.replace(/\r\n/gu, '\n') ?? field;
}

/** The field after the user rewrote the shown text; clearing everything removes the field. */
export function editNodeFrontmatterText(field: string, text: string) {
  if (!text.trim()) return null;
  const parts = splitLeadingFrontmatter(field);
  if (!parts) return `---\n${text}\n---\n`;
  return joinLeadingFrontmatter(parts, text.replace(/\n/gu, parts.newline));
}

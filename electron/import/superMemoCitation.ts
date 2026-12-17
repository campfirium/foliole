import type { SuperMemoCitation } from '../../lib/core/import/superMemoCitation.js';
import { findLeadingFrontmatter } from '../../lib/core/markdown/leadingFrontmatter.js';

export { addSuperMemoCitation, describeSuperMemoCitation, superMemoCitationOrigin, type SuperMemoCitation } from '../../lib/core/import/superMemoCitation.js';

export function removeSuperMemoCitation(value: string, { placement, text }: SuperMemoCitation) {
  if (placement === 'body' || placement === 'content-end') {
    const suffix = '\n\n' + text;
    const start = value.lastIndexOf(suffix);
    const end = start + suffix.length;
    return start >= 0 && value.indexOf(suffix) === start && (end === value.length || value.startsWith('\n\n', end))
      ? value.slice(0, start) + value.slice(end) : null;
  }
  const block = findLeadingFrontmatter(value);
  if (!block || block.newline !== '\n' || block.empty) return null;
  const header = block.frontmatter;
  const start = header.lastIndexOf(text);
  const end = start + text.length;
  if (start < 0 || header.indexOf(text) !== start ||
      (start > 0 && header[start - 1] !== '\n') || (end < header.length && header[end] !== '\n')) return null;
  const remaining = [header.slice(0, start).replace(/\n$/u, ''), header.slice(end).replace(/^\n/u, '')].filter(Boolean).join('\n');
  const body = value.slice(block.bodyStart - block.closingNewline.length);
  return remaining ? `---\n${remaining}\n---${body}` : body.replace(/^\n\n/u, '');
}

import { findLeadingFrontmatter } from '../markdown/leadingFrontmatter.js';

const BLOCKQUOTE_PATTERN = /^\s{0,3}>/;
const FENCE_PATTERN = /^\s{0,3}(```|~~~)/;
const HEADING_PATTERN = /^(\s{0,3})(#+)([ \t]+.*)$/;

function collectBodyHeadingStats(lines: string[]) {
  const levels: number[] = [];
  let levelOneCount = 0;
  let activeFence: '```' | '~~~' | null = null;

  for (const line of lines) {
    if (BLOCKQUOTE_PATTERN.test(line)) {
      continue;
    }

    const fenceMatch = line.match(FENCE_PATTERN);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (marker !== '```' && marker !== '~~~') {
        continue;
      }
      activeFence = activeFence === marker ? null : marker;
      continue;
    }

    if (activeFence) {
      continue;
    }

    const headingMatch = line.match(HEADING_PATTERN);
    if (headingMatch) {
      const markers = headingMatch[2];
      if (!markers) {
        continue;
      }
      const level = markers.length;
      levels.push(level);
      if (level === 1) {
        levelOneCount += 1;
      }
    }
  }

  return { levelOneCount, levels };
}

/** `#` lines inside the leading YAML block are comments, not headings: only the body is normalized. */
export function normalizeImportedMarkdownHeadings(content: string) {
  const bodyStart = findLeadingFrontmatter(content)?.bodyStart ?? 0;
  return `${content.slice(0, bodyStart)}${normalizeBodyHeadings(content.slice(bodyStart))}`;
}

function normalizeBodyHeadings(content: string) {
  const lines = content.split('\n');
  const { levelOneCount, levels: headingLevels } = collectBodyHeadingStats(lines);
  const highestLevel = Math.min(...headingLevels);

  if (!Number.isFinite(highestLevel)) {
    return content;
  }

  if (highestLevel === 1 && levelOneCount === 1) {
    return content;
  }

  const levelOffset = 2 - highestLevel;
  if (levelOffset === 0) {
    return content;
  }

  let activeFence: '```' | '~~~' | null = null;

  return lines
    .map((line) => {
      if (BLOCKQUOTE_PATTERN.test(line)) {
        return line;
      }

      const fenceMatch = line.match(FENCE_PATTERN);
      if (fenceMatch) {
        const marker = fenceMatch[1];
        if (marker !== '```' && marker !== '~~~') {
          return line;
        }
        activeFence = activeFence === marker ? null : marker;
        return line;
      }

      if (activeFence) {
        return line;
      }

      const headingMatch = line.match(HEADING_PATTERN);
      if (!headingMatch) {
        return line;
      }

      const indent = headingMatch[1] ?? '';
      const markers = headingMatch[2];
      const suffix = headingMatch[3] ?? '';
      if (!markers) {
        return line;
      }
      const nextLevel = markers.length + levelOffset;
      return `${indent}${'#'.repeat(nextLevel)}${suffix}`;
    })
    .join('\n');
}
